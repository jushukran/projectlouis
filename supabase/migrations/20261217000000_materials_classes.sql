-- Phase 3b (Materials & classes): the business's resource library (files and links) and its class / webinar
-- schedule with client bookings.
--
--  * resources: the team writes directly (RLS is_team). kind 'file' points at a PRIVATE Storage object named
--    `<org_id>/<resource_id>/<file>` (the app picks the id, inserts the row, then uploads); kind 'link' holds a URL.
--    audience: draft (team only), all (every client of the business), selected (clients in resource_shares).
--  * Storage policies on bucket `resources` follow the resource row: the object's folder must name a resource the
--    caller can see through RLS (team: all; client: published to them). Only the team writes, and only into a
--    folder of a resource of their current business. Clients open files through signed URLs.
--  * classes: the team writes directly; clients of the business read every class (canceled ones too, to show it).
--    starts_at is timestamptz; the app enters and shows it in organizations.timezone.
--  * class_bookings: RPC only. book_class locks the class row, so capacity holds under concurrent bookings;
--    no booking or cancelling once the class has started (server now()). Cancelling deletes the booking.
--    Clients see the number booked through the computed field classes.booked_count (no one else's bookings).
--  * Rows cascade with the membership (removal / account deletion); deleting a resource leaves its Storage object
--    for the app to remove first.

create table public.resources (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  title        text not null check (length(trim(title)) between 2 and 120),
  description  text check (length(description) <= 500),
  kind         text not null check (kind in ('file', 'link')),
  url          text check (url ~ '^https?://[^\s]+$' and length(url) <= 1000),
  file_path    text,
  file_name    text check (length(file_name) between 1 and 200),
  mime_type    text check (mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  topics       text[] not null default '{}' check (coalesce(array_ndims(topics), 1) = 1 and topics <@ array[
                 'nutrition', 'recipes', 'training', 'cycle', 'mindset', 'webinar']::text[]),
  phase        text check (phase in ('menstrual', 'follicular', 'ovulatory', 'luteal')),
  audience     text not null default 'draft' check (audience in ('draft', 'all', 'selected')),
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  check ((kind = 'link' and url is not null and file_path is null)
      or (kind = 'file' and url is null and file_path is not null and file_name is not null and mime_type is not null
          and file_path = org_id::text || '/' || id::text || '/' || file_name))
);
call public.make_tenant_table('public.resources');

create table public.resource_shares (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  resource_id  uuid not null,
  user_id      uuid not null,
  created_at   timestamptz not null default now(),
  unique (org_id, resource_id, user_id),
  foreign key (org_id, resource_id) references public.resources (org_id, id) on delete cascade,
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.resource_shares');

create table public.classes (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  title         text not null check (length(trim(title)) between 2 and 120),
  description   text check (length(description) <= 1000),
  starts_at     timestamptz not null,
  duration_min  integer not null check (duration_min between 5 and 600),
  online_url    text check (online_url ~ '^https?://[^\s]+$' and length(online_url) <= 1000),
  location      text check (length(trim(location)) between 2 and 200),
  capacity      integer not null check (capacity between 1 and 1000),
  canceled_at   timestamptz,
  updated_at    timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  check (online_url is not null or location is not null)
);
call public.make_tenant_table('public.classes');
create index classes_starts_idx on public.classes (org_id, starts_at);

create table public.class_bookings (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  class_id    uuid not null,
  user_id     uuid not null,
  created_at  timestamptz not null default now(),
  unique (org_id, class_id, user_id),
  foreign key (org_id, class_id) references public.classes (org_id, id) on delete cascade,
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.class_bookings');

-- The team writes resources and classes directly: the server stamps the times, whatever the request says.
create function public.materials_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  if tg_table_name = 'classes' then
    -- canceled_at is a switch: the app sends any time, the server keeps the first one.
    new.canceled_at := case when new.canceled_at is null then null
                            when tg_op = 'UPDATE' and old.canceled_at is not null then old.canceled_at
                            else now() end;
  end if;
  return new;
end $$;
create trigger materials_stamp before insert or update on public.resources
  for each row execute function public.materials_stamp();
create trigger materials_stamp before insert or update on public.classes
  for each row execute function public.materials_stamp();

-- ───────────────────────── Policies ─────────────────────────

create policy team_all on public.resources for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy client_read on public.resources for select to authenticated
  using (public.my_role() = 'customer'
         and (audience = 'all'
              or (audience = 'selected' and exists (select 1 from public.resource_shares s
                                                     where s.org_id = resources.org_id and s.resource_id = resources.id
                                                       and s.user_id = auth.uid()))));

create policy team_all on public.resource_shares for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy self_read on public.resource_shares for select to authenticated using (user_id = auth.uid());

create policy team_all on public.classes for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy client_read on public.classes for select to authenticated using (public.my_role() = 'customer');

create policy team_read on public.class_bookings for select to authenticated using (public.is_team());
create policy self_read on public.class_bookings for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.class_bookings from anon, authenticated;

-- ───────────────────────── Computed field and RPCs ─────────────────────────

-- How many are booked on a class (PostgREST: select=*,booked_count). Runs as app_definer, whose RLS still pins
-- it to the caller's current business, so a forged row of another business counts 0.
create function public.booked_count(c public.classes) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.class_bookings b where b.org_id = c.org_id and b.class_id = c.id
$$;
alter function public.booked_count(public.classes) owner to app_definer;

-- A client books a class of their current business. Already booked: ok (idempotent).
-- Refusals: not_client, not_found, canceled, started, full.
create function public.book_class(p_class uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v public.classes;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  -- Row lock: concurrent bookings of one class queue here, so the count below can't go stale.
  select * into v from public.classes where id = p_class and org_id = public.current_org() for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v.canceled_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'canceled');
  end if;
  if v.starts_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'started');
  end if;
  if exists (select 1 from public.class_bookings where org_id = v.org_id and class_id = v.id and user_id = auth.uid()) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from public.class_bookings where org_id = v.org_id and class_id = v.id) >= v.capacity then
    return jsonb_build_object('ok', false, 'reason', 'full');
  end if;
  insert into public.class_bookings (org_id, class_id, user_id) values (v.org_id, v.id, auth.uid());
  return jsonb_build_object('ok', true);
end $$;
alter function public.book_class(uuid) owner to app_definer;

-- A client cancels their booking before the class starts. Refusals: not_client, not_found, started.
create function public.cancel_booking(p_class uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_starts timestamptz;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  select c.starts_at into v_starts from public.classes c
    join public.class_bookings b on b.org_id = c.org_id and b.class_id = c.id and b.user_id = auth.uid()
   where c.id = p_class and c.org_id = public.current_org();
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_starts <= now() then
    return jsonb_build_object('ok', false, 'reason', 'started');
  end if;
  delete from public.class_bookings
   where org_id = public.current_org() and class_id = p_class and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
alter function public.cancel_booking(uuid) owner to app_definer;

-- ───────────────────────── Resource storage (private) ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resources', 'resources', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Read: the team reads its business's folder (so files of a deleted resource can still be removed); others need
-- the object's folder to name a resource they can see (RLS on resources: a client it is published to).
-- Write: the team, into a folder of a resource of their current business.
create policy resources_read on storage.objects for select to authenticated
  using (bucket_id = 'resources'
         and ((public.is_team() and split_part(name, '/', 1) = public.current_org()::text)
              or exists (select 1 from public.resources r
                          where r.org_id::text = split_part(name, '/', 1) and r.id::text = split_part(name, '/', 2))));
create policy resources_write on storage.objects for insert to authenticated
  with check (bucket_id = 'resources' and public.is_team()
              and split_part(name, '/', 1) = public.current_org()::text
              and exists (select 1 from public.resources r
                           where r.org_id::text = split_part(name, '/', 1) and r.id::text = split_part(name, '/', 2)));
create policy resources_update on storage.objects for update to authenticated
  using (bucket_id = 'resources' and public.is_team() and split_part(name, '/', 1) = public.current_org()::text)
  with check (bucket_id = 'resources' and public.is_team()
              and split_part(name, '/', 1) = public.current_org()::text
              and exists (select 1 from public.resources r
                           where r.org_id::text = split_part(name, '/', 1) and r.id::text = split_part(name, '/', 2)));
create policy resources_delete on storage.objects for delete to authenticated
  using (bucket_id = 'resources' and public.is_team() and split_part(name, '/', 1) = public.current_org()::text);

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.materials_stamp() from public, anon, authenticated;
revoke execute on function public.booked_count(public.classes), public.book_class(uuid), public.cancel_booking(uuid)
  from public, anon;
grant  execute on function public.booked_count(public.classes), public.book_class(uuid), public.cancel_booking(uuid)
  to authenticated;
