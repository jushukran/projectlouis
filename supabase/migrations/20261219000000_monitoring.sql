-- Phase 4 (Goals & monitoring): client goals, body metrics, progress photos, weekly check-ins, a coach ↔ client
-- message thread, and the compliance flags behind the coach's Clients tab.
--
--  * Every row belongs to one client membership: (org_id, user_id) references org_members and cascades with
--    removal / account deletion. The team (owner + staff) reads all of them; clients read only their own.
--  * goals: written directly. A client writes their own; the team writes goals for any client of the business.
--    The server stamps times, who set the goal and when it was achieved. For weight / body_fat / waist goals the
--    app shows progress from the latest body_metrics row; lift / habit / custom goals keep current_value.
--  * body_metrics: one row per client per LOCAL date, stored metric (kg, %, cm; 2 decimals so pounds and inches
--    round-trip); client_profiles.units is display only. RPC only (log_body_metrics): the whole day is replaced, an empty day deletes the row.
--  * progress_photos: the client inserts / deletes their own rows; the app picks the id, inserts the row, then
--    uploads to the PRIVATE bucket `progress-photos` as `<org_id>/<user_id>/<photo_id>.<ext>`. Storage reads follow
--    the row (client: own; team: clients of the current business); only the client writes, into their own folder.
--  * check_ins: one per client per week (week = Monday in organizations.timezone, server now()). RPC only:
--    submit_check_in (re-submitting the same week replaces it until the coach replies), reply_check_in (team).
--  * messages: one thread per client membership (client_id). RPC only (send_message); sender_id is not a foreign
--    key, so messages stay when a coach leaves.
--  * client_flags(): per client of the current business, the facts behind the compliance flags (team only).

create table public.goals (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  user_id        uuid not null,
  title          text not null check (length(trim(title)) between 2 and 80),
  metric         text not null check (metric in ('weight', 'body_fat', 'waist', 'lift', 'habit', 'custom')),
  unit           text check (length(trim(unit)) between 1 and 12),
  start_value    numeric(7, 2) check (start_value between 0 and 100000),
  target_value   numeric(7, 2) not null check (target_value between 0 and 100000),
  current_value  numeric(7, 2) check (current_value between 0 and 100000),
  due_on         date,
  status         text not null default 'active' check (status in ('active', 'achieved', 'dropped')),
  achieved_at    timestamptz,
  created_by     uuid,
  updated_at     timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  check (unit is null or metric = 'custom'),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.goals');
create index goals_user_idx on public.goals (org_id, user_id);

create table public.body_metrics (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  user_id       uuid not null,
  measured_on   date not null,
  weight_kg     numeric(5, 2) check (weight_kg between 25 and 350),
  body_fat_pct  numeric(3, 1) check (body_fat_pct between 3 and 70),
  waist_cm      numeric(5, 2) check (waist_cm between 30 and 250),
  hips_cm       numeric(5, 2) check (hips_cm between 30 and 250),
  chest_cm      numeric(5, 2) check (chest_cm between 30 and 250),
  arm_cm        numeric(5, 2) check (arm_cm between 10 and 100),
  thigh_cm      numeric(5, 2) check (thigh_cm between 20 and 150),
  updated_at    timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  check (coalesce(weight_kg, body_fat_pct, waist_cm, hips_cm, chest_cm, arm_cm, thigh_cm) is not null),
  unique (org_id, user_id, measured_on),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.body_metrics');

create table public.progress_photos (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  user_id     uuid not null,
  taken_on    date not null,
  pose        text not null check (pose in ('front', 'side', 'back', 'other')),
  file_path   text not null unique,
  created_at  timestamptz not null default now(),
  check (file_path ~ ('^' || org_id::text || '/' || user_id::text || '/' || id::text || '\.(jpg|png|webp)$')),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.progress_photos');
create index progress_photos_user_idx on public.progress_photos (org_id, user_id, taken_on desc);

create table public.check_ins (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  user_id       uuid not null,
  week_start    date not null check (extract(isodow from week_start) = 1),
  energy        smallint not null check (energy between 1 and 5),
  sleep         smallint not null check (sleep between 1 and 5),
  stress        smallint not null check (stress between 1 and 5),
  mood          smallint not null check (mood between 1 and 5),
  nutrition     smallint not null check (nutrition between 1 and 5),
  workouts      text not null check (workouts in ('all', 'most', 'some', 'none')),
  note          text check (length(note) <= 500),
  coach_reply   text check (length(trim(coach_reply)) between 1 and 1000),
  replied_by    uuid,
  replied_at    timestamptz,
  submitted_at  timestamptz not null default now(),
  check ((coach_reply is null) = (replied_at is null)),
  unique (org_id, user_id, week_start),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.check_ins');

create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  client_id   uuid not null,
  sender_id   uuid not null,
  body        text not null check (length(trim(body)) between 1 and 2000),
  created_at  timestamptz not null default now(),
  foreign key (org_id, client_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.messages');
create index messages_thread_idx on public.messages (org_id, client_id, created_at);

-- Goals and photos are written directly: the server stamps times and authorship, whatever the request says.
create function public.monitoring_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
    new.user_id := old.user_id;
  end if;
  if tg_table_name = 'goals' then
    new.updated_at := now();
    new.created_by := case when tg_op = 'INSERT' then auth.uid() else old.created_by end;
    new.achieved_at := case when new.status <> 'achieved' then null
                            when tg_op = 'UPDATE' and old.achieved_at is not null then old.achieved_at
                            else now() end;
  end if;
  return new;
end $$;
create trigger monitoring_stamp before insert or update on public.goals
  for each row execute function public.monitoring_stamp();
create trigger monitoring_stamp before insert or update on public.progress_photos
  for each row execute function public.monitoring_stamp();

-- Today's date in the business's timezone (the week of a check-in). Callable: it reveals only the caller's own
-- business's timezone, which RLS on organizations already shows them.
create function public.org_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone coalesce((select timezone from public.organizations where id = public.current_org()), 'UTC'))::date
$$;

-- ───────────────────────── Policies ─────────────────────────

create policy self_all on public.goals for all to authenticated
  using (user_id = auth.uid() and public.my_role() = 'customer')
  with check (user_id = auth.uid() and public.my_role() = 'customer');
create policy team_all on public.goals for all to authenticated
  using (public.is_team())
  with check (public.is_team() and exists (select 1 from public.org_members m
                                            where m.org_id = goals.org_id and m.user_id = goals.user_id
                                              and m.role = 'customer'));

create policy self_read on public.body_metrics for select to authenticated using (user_id = auth.uid());
create policy team_read on public.body_metrics for select to authenticated using (public.is_team());
revoke insert, update, delete on public.body_metrics from anon, authenticated;

create policy self_read on public.progress_photos for select to authenticated using (user_id = auth.uid());
create policy self_insert on public.progress_photos for insert to authenticated
  with check (user_id = auth.uid() and public.my_role() = 'customer');
create policy self_delete on public.progress_photos for delete to authenticated
  using (user_id = auth.uid() and public.my_role() = 'customer');
create policy team_read on public.progress_photos for select to authenticated using (public.is_team());
revoke update on public.progress_photos from anon, authenticated;

create policy self_read on public.check_ins for select to authenticated using (user_id = auth.uid());
create policy team_read on public.check_ins for select to authenticated using (public.is_team());
revoke insert, update, delete on public.check_ins from anon, authenticated;

create policy self_read on public.messages for select to authenticated using (client_id = auth.uid());
create policy team_read on public.messages for select to authenticated using (public.is_team());
revoke insert, update, delete on public.messages from anon, authenticated;

-- ───────────────────────── RPCs ─────────────────────────

-- The client records one day's measurements (their local date, stored metric): the whole day is replaced;
-- an empty day deletes the row. Refusals: not_client, invalid (+ field).
create function public.log_body_metrics(p_day date, p_weight_kg numeric, p_body_fat_pct numeric, p_waist_cm numeric,
                                        p_hips_cm numeric, p_chest_cm numeric, p_arm_cm numeric, p_thigh_cm numeric)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_field text;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if p_day is null or p_day > current_date + 1 or p_day < current_date - 3650 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'day');
  end if;
  if coalesce(p_weight_kg, p_body_fat_pct, p_waist_cm, p_hips_cm, p_chest_cm, p_arm_cm, p_thigh_cm) is null then
    delete from public.body_metrics where org_id = public.current_org() and user_id = auth.uid() and measured_on = p_day;
    return jsonb_build_object('ok', true, 'deleted', true);
  end if;
  begin
    insert into public.body_metrics as b (org_id, user_id, measured_on, weight_kg, body_fat_pct, waist_cm, hips_cm,
                                          chest_cm, arm_cm, thigh_cm)
    values (public.current_org(), auth.uid(), p_day, round(p_weight_kg, 2), round(p_body_fat_pct, 1), round(p_waist_cm, 2),
            round(p_hips_cm, 2), round(p_chest_cm, 2), round(p_arm_cm, 2), round(p_thigh_cm, 2))
    on conflict (org_id, user_id, measured_on) do update set
      weight_kg = excluded.weight_kg, body_fat_pct = excluded.body_fat_pct, waist_cm = excluded.waist_cm,
      hips_cm = excluded.hips_cm, chest_cm = excluded.chest_cm, arm_cm = excluded.arm_cm, thigh_cm = excluded.thigh_cm,
      updated_at = now()
    where b.org_id = excluded.org_id and b.user_id = excluded.user_id and b.measured_on = excluded.measured_on;
  exception when check_violation or numeric_value_out_of_range then
    get stacked diagnostics v_field = constraint_name;
    return jsonb_build_object('ok', false, 'reason', 'invalid',
                              'field', coalesce(nullif(regexp_replace(v_field, '^body_metrics_(.*)_check$', '\1'), ''), 'value'));
  end;
  return jsonb_build_object('ok', true);
end $$;
alter function public.log_body_metrics(date, numeric, numeric, numeric, numeric, numeric, numeric, numeric) owner to app_definer;

-- The client checks in for this week (Monday in the business's timezone). Re-submitting replaces the answers
-- until the coach has replied. Refusals: not_client, invalid (+ field), replied.
create function public.submit_check_in(p_energy integer, p_sleep integer, p_stress integer, p_mood integer,
                                       p_nutrition integer, p_workouts text, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_week date := public.org_today() - (extract(isodow from public.org_today())::integer - 1);
  v_id    uuid;
  v_field text;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if exists (select 1 from public.check_ins where org_id = public.current_org() and user_id = auth.uid()
                and week_start = v_week and replied_at is not null) then
    return jsonb_build_object('ok', false, 'reason', 'replied');
  end if;
  v_field := case when p_energy is null or p_energy not between 1 and 5 then 'energy'
                  when p_sleep is null or p_sleep not between 1 and 5 then 'sleep'
                  when p_stress is null or p_stress not between 1 and 5 then 'stress'
                  when p_mood is null or p_mood not between 1 and 5 then 'mood'
                  when p_nutrition is null or p_nutrition not between 1 and 5 then 'nutrition'
                  when p_workouts is null or p_workouts not in ('all', 'most', 'some', 'none') then 'workouts'
                  when length(p_note) > 500 then 'note' end;
  if v_field is not null then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', v_field);
  end if;
  insert into public.check_ins as c (org_id, user_id, week_start, energy, sleep, stress, mood, nutrition, workouts, note)
  values (public.current_org(), auth.uid(), v_week, p_energy, p_sleep, p_stress, p_mood, p_nutrition, p_workouts,
          nullif(trim(p_note), ''))
  on conflict (org_id, user_id, week_start) do update set
    energy = excluded.energy, sleep = excluded.sleep, stress = excluded.stress, mood = excluded.mood,
    nutrition = excluded.nutrition, workouts = excluded.workouts, note = excluded.note, submitted_at = now()
  where c.org_id = excluded.org_id and c.user_id = excluded.user_id and c.week_start = excluded.week_start
    and c.replied_at is null
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'replied');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'week_start', v_week);
end $$;
alter function public.submit_check_in(integer, integer, integer, integer, integer, text, text) owner to app_definer;

-- The team replies to (or edits the reply on) a check-in of a client of the current business.
-- Refusals: not_team, not_found, invalid.
create function public.reply_check_in(p_check_in uuid, p_reply text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then
    return jsonb_build_object('ok', false, 'reason', 'not_team');
  end if;
  if p_reply is null or length(trim(p_reply)) not between 1 and 1000 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  update public.check_ins set coach_reply = trim(p_reply), replied_by = auth.uid(), replied_at = now()
   where id = p_check_in and org_id = public.current_org();
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;
alter function public.reply_check_in(uuid, text) owner to app_definer;

-- A message in a client's thread. A client writes only to their own thread (p_client null or themself); the team
-- writes to any client of the current business. Refusals: not_allowed, not_found, invalid.
create function public.send_message(p_client uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_client uuid;
  v_id     uuid;
begin
  if public.my_role() = 'customer' then
    if p_client is not null and p_client <> auth.uid() then
      return jsonb_build_object('ok', false, 'reason', 'not_allowed');
    end if;
    v_client := auth.uid();
  elsif public.is_team() then
    select m.user_id into v_client from public.org_members m
     where m.org_id = public.current_org() and m.user_id = p_client and m.role = 'customer';
    if v_client is null then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
  else
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  if p_body is null or length(trim(p_body)) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  insert into public.messages (org_id, client_id, sender_id, body)
  values (public.current_org(), v_client, auth.uid(), trim(p_body))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
alter function public.send_message(uuid, text) owner to app_definer;

-- Facts behind the compliance flags, per client of the current business (team only; invoker, so RLS applies).
-- week_start is this week's Monday in the business's timezone; the app decides what counts as a flag.
create function public.client_flags()
returns table (user_id uuid, last_check_in date, workouts_week integer, has_program boolean, last_metric date,
               week_start date)
language sql stable set search_path = public as $$
  with w as (
    select public.org_today() - (extract(isodow from public.org_today())::integer - 1) as d,
           coalesce((select timezone from public.organizations where id = public.current_org()), 'UTC') as tz
  )
  select m.user_id,
         (select max(c.week_start) from public.check_ins c where c.org_id = m.org_id and c.user_id = m.user_id),
         (select count(*)::integer from public.workout_sessions s
           where s.org_id = m.org_id and s.user_id = m.user_id and s.completed_at >= (w.d::timestamp at time zone w.tz)),
         exists (select 1 from public.program_assignments a
                  where a.org_id = m.org_id and a.user_id = m.user_id and a.ended_at is null),
         (select max(b.measured_on) from public.body_metrics b where b.org_id = m.org_id and b.user_id = m.user_id),
         w.d
    from public.org_members m, w
   where public.is_team() and m.org_id = public.current_org() and m.role = 'customer'
$$;

-- ───────────────────────── Progress photo storage (private) ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Read: an object whose photo row the caller can see (RLS: client own; team the current business), or a
-- client's own folder (so a file whose row is gone can still be removed).
-- Write: a client, into their own folder of the current business, for a photo row of theirs. No overwrites.
create policy progress_read on storage.objects for select to authenticated
  using (bucket_id = 'progress-photos'
         and (exists (select 1 from public.progress_photos p where p.file_path = objects.name)
              or (public.my_role() = 'customer' and split_part(objects.name, '/', 1) = public.current_org()::text
                  and split_part(objects.name, '/', 2) = auth.uid()::text)));
create policy progress_write on storage.objects for insert to authenticated
  with check (bucket_id = 'progress-photos' and public.my_role() = 'customer'
              and split_part(objects.name, '/', 1) = public.current_org()::text
              and split_part(objects.name, '/', 2) = auth.uid()::text
              and exists (select 1 from public.progress_photos p
                           where p.file_path = objects.name and p.user_id = auth.uid()));
create policy progress_delete on storage.objects for delete to authenticated
  using (bucket_id = 'progress-photos' and public.my_role() = 'customer'
         and split_part(objects.name, '/', 1) = public.current_org()::text
         and split_part(objects.name, '/', 2) = auth.uid()::text);

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.monitoring_stamp() from public, anon, authenticated;
revoke execute on function public.org_today(), public.client_flags(),
  public.log_body_metrics(date, numeric, numeric, numeric, numeric, numeric, numeric, numeric),
  public.submit_check_in(integer, integer, integer, integer, integer, text, text),
  public.reply_check_in(uuid, text), public.send_message(uuid, text)
  from public, anon;
grant execute on function public.org_today(), public.client_flags(),
  public.log_body_metrics(date, numeric, numeric, numeric, numeric, numeric, numeric, numeric),
  public.submit_check_in(integer, integer, integer, integer, integer, text, text),
  public.reply_check_in(uuid, text), public.send_message(uuid, text)
  to authenticated;
