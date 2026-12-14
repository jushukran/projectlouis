-- Starting a business, inviting people, and managing the team.
--
--  * create_organization: any signed-in user starts a business (one per hour), becomes its owner, switches to it.
--  * org_invites: the owner invites a staff member or a customer by email. Roles are never self-selected: an
--    invite names the role, and only that email can take it (matched on the auth email, so keep "Confirm email"
--    ON in Supabase Auth). A new signup with an invited email joins directly.
--  * join_org(slug): a signed-in user joins from a business's public link as `pending`; the owner then gives
--    them a role. Signing up from that link (metadata org_slug) does the same.
--  * set_member_role / remove_member / leave_org: team management. guard_last_owner keeps one owner per org.
--
-- Postgres-owned (they act on an org the caller isn't in yet, or on the caller's own membership): create_organization,
-- my_invites, accept_invite, join_org and the internal join_member / caller_email. Everything else runs as
-- app_definer, so RLS keeps it inside the caller's current org.

create table public.org_invites (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  email        text not null check (email ~ '^[^@\s]+@[^@\s]+$'),
  role         public.member_role not null check (role in ('staff', 'customer')),
  invited_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '14 days',
  accepted_at  timestamptz
);
call public.make_tenant_table('public.org_invites');
create index org_invites_email_idx on public.org_invites (lower(email)) where accepted_at is null;
create unique index org_invites_one_open on public.org_invites (org_id, lower(email)) where accepted_at is null;
-- Writes go through create_invite / revoke_invite / accept_invite only.
create policy owner_read on public.org_invites for select to authenticated using (public.is_owner());
revoke insert, update, delete on public.org_invites from anon, authenticated;

-- ───────────────────────── Owner RPCs (app_definer) ─────────────────────────

create function public.create_invite(p_email text, p_role public.member_role) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if not public.is_owner() then raise exception 'only the owner can invite people'; end if;
  if p_role not in ('staff', 'customer') then raise exception 'invite a staff member or a customer'; end if;
  if exists (select 1 from public.org_members m join public.profiles p on p.id = m.user_id
              where m.org_id = public.current_org() and lower(p.email) = v_email and m.role <> 'pending') then
    raise exception 'that person is already a member';
  end if;
  delete from public.org_invites where lower(email) = v_email and accepted_at is null;
  insert into public.org_invites (email, role, invited_by) values (v_email, p_role, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
alter function public.create_invite(text, public.member_role) owner to app_definer;

create function public.revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'only the owner can cancel invites'; end if;
  delete from public.org_invites where id = p_invite and accepted_at is null;
end $$;
alter function public.revoke_invite(uuid) owner to app_definer;

create function public.set_member_role(p_user uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'only the owner can change roles'; end if;
  if p_user = auth.uid() then raise exception 'you can''t change your own role'; end if;
  if p_role = 'pending' then raise exception 'choose owner, staff or customer'; end if;
  update public.org_members set role = p_role where org_id = public.current_org() and user_id = p_user;
  if not found then raise exception 'not a member of this business'; end if;
end $$;
alter function public.set_member_role(uuid, public.member_role) owner to app_definer;

create function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'only the owner can remove people'; end if;
  if p_user = auth.uid() then raise exception 'use "Leave business" to remove yourself'; end if;
  delete from public.org_members where org_id = public.current_org() and user_id = p_user;
  if not found then raise exception 'not a member of this business'; end if;
end $$;
alter function public.remove_member(uuid) owner to app_definer;

-- The last owner can't leave (guard_last_owner).
create function public.leave_org() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.org_members where org_id = public.current_org() and user_id = auth.uid();
  if not found then raise exception 'you are not in a business'; end if;
end $$;
alter function public.leave_org() owner to app_definer;

-- ─────────────── Membership changes (postgres-owned, reviewed) ───────────────

-- Internal: gives p_user p_role in p_org (pending may be raised; another real role is left alone) and
-- switches to that org. Not callable from the API.
create function public.join_member(p_user uuid, p_org uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_current public.member_role;
begin
  select role into v_current from public.org_members where org_id = p_org and user_id = p_user;
  if v_current is not null and v_current not in ('pending', p_role) then
    raise exception 'you are already % at that business', v_current;
  end if;
  insert into public.org_members (org_id, user_id, role) values (p_org, p_user, p_role)
  on conflict (org_id, user_id) do update set role = excluded.role, deactivated_at = null;
  update public.profiles set active_org_id = p_org where id = p_user;
end $$;

create function public.caller_email() returns text
language sql stable security definer set search_path = public as $$
  select lower(email) from auth.users where id = auth.uid()
$$;

create function public.my_invites()
returns table (id uuid, org_id uuid, org_name text, role public.member_role, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, i.org_id, o.name, i.role, i.expires_at
    from public.org_invites i join public.organizations o on o.id = i.org_id
   where lower(i.email) = public.caller_email() and i.accepted_at is null and i.expires_at > now()
     and not exists (select 1 from public.org_members m
                      where m.org_id = i.org_id and m.user_id = auth.uid() and m.role = i.role)
   order by i.created_at
$$;

create function public.accept_invite(p_invite uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v public.org_invites;
begin
  select * into v from public.org_invites
   where id = p_invite and accepted_at is null and expires_at > now() for update;
  if not found or lower(v.email) is distinct from public.caller_email() then
    raise exception 'invite not found or expired';
  end if;
  perform public.join_member(auth.uid(), v.org_id, v.role);
  update public.org_invites set accepted_at = now() where id = v.id;
  return v.org_id;
end $$;

create function public.join_org(p_slug text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select id into v_org from public.organizations where slug = lower(p_slug);
  if v_org is null then raise exception 'no business has that link'; end if;
  if exists (select 1 from public.org_members where org_id = v_org and user_id = auth.uid()) then
    update public.profiles set active_org_id = v_org where id = auth.uid();
  else
    perform public.join_member(auth.uid(), v_org, 'pending');
  end if;
  return v_org;
end $$;

create function public.create_organization(p_name text, p_slug text, p_timezone text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'enter the business name'; end if;
  if exists (select 1 from public.organizations
              where created_by = auth.uid() and created_at > now() - interval '1 hour') then
    raise exception 'you can start one new business per hour';
  end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then
    raise exception 'unknown time zone %', p_timezone;
  end if;
  if lower(p_slug) !~ '^[a-z0-9][a-z0-9-]{1,62}$' then
    raise exception 'link: 2 to 63 lowercase letters, digits or dashes';
  end if;
  if exists (select 1 from public.organizations where slug = lower(p_slug)) then
    raise exception 'that link is taken';
  end if;

  insert into public.organizations (slug, name, timezone, created_by)
  values (lower(p_slug), trim(p_name), p_timezone, auth.uid())
  returning id into v_org;
  insert into public.org_members (org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  update public.profiles set active_org_id = v_org where id = auth.uid();
  return v_org;
end $$;

-- ───────────────────────── Signup joins ─────────────────────────

-- An open invite for the email decides the org and role; otherwise a public link (metadata org_slug) joins
-- that org as pending; otherwise the user has no business yet (the app offers "Start a business").
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_invite public.org_invites;
  v_org uuid;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''));

  select * into v_invite from public.org_invites
   where lower(email) = lower(new.email) and accepted_at is null and expires_at > now()
   order by created_at desc limit 1;
  if v_invite.id is not null then
    perform public.join_member(new.id, v_invite.org_id, v_invite.role);
    update public.org_invites set accepted_at = now() where id = v_invite.id;
    return new;
  end if;

  select id into v_org from public.organizations where slug = lower(new.raw_user_meta_data ->> 'org_slug');
  if v_org is not null then
    perform public.join_member(new.id, v_org, 'pending');
  end if;
  return new;
end $$;

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.join_member(uuid, uuid, public.member_role), public.caller_email()
  from public, anon, authenticated, app_definer;
revoke execute on function public.create_invite(text, public.member_role), public.revoke_invite(uuid),
  public.set_member_role(uuid, public.member_role), public.remove_member(uuid), public.leave_org(),
  public.my_invites(), public.accept_invite(uuid), public.join_org(text),
  public.create_organization(text, text, text) from public, anon;
grant  execute on function public.create_invite(text, public.member_role), public.revoke_invite(uuid),
  public.set_member_role(uuid, public.member_role), public.remove_member(uuid), public.leave_org(),
  public.my_invites(), public.accept_invite(uuid), public.join_org(text),
  public.create_organization(text, text, text) to authenticated;
