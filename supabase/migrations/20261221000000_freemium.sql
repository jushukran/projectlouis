-- Phase 6 (Freemium): clients use the app free; paid features need an entitlement. Replaces the org-pays model for
-- this app (platform_settings.subscriptions_enabled / org_active_* stay as they are, off).
--
--  * organizations.paywall: off by default, so nothing is gated until the owner opens paid services (set_paywall).
--    Off: has_entitlement() is true for everyone. The team is always entitled.
--  * client_entitlements: one row per client membership × feature × source (stripe | apple | google | comp), with an
--    optional expires_at (null = no end). 'premium' grants every feature. RPC only: the owner comps (comp_client,
--    end_comp); store purchases will be written by a service-role webhook later.
--  * Features: programs (programs and workouts, start_workout/log_set), guidance (cycle phase guidance), library
--    (resources and their files), classes (book_class), coaching (submit_check_in, send_message by a client).
--    Free whatever the paywall: account, intake, cycle log + today's phase, the class schedule, goals, body metrics,
--    progress photos, challenges, and every client's own history (logs, bookings, check-ins, messages stay readable).
--  * Content rows get access free | premium (programs, resources, cycle_guidance, classes; default premium): a free
--    row needs no entitlement. locked_content() lists what a client could unlock (titles only, never urls or files).
--  * Refusal for a gated RPC: {ok:false, reason:'premium_required'}.

alter table public.organizations add column paywall boolean not null default false;
alter table public.programs add column access text not null default 'premium' check (access in ('free', 'premium'));
alter table public.resources add column access text not null default 'premium' check (access in ('free', 'premium'));
alter table public.cycle_guidance add column access text not null default 'premium' check (access in ('free', 'premium'));
alter table public.classes add column access text not null default 'premium' check (access in ('free', 'premium'));

create table public.client_entitlements (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  user_id     uuid not null,
  feature     text not null check (feature in ('premium', 'programs', 'guidance', 'library', 'classes', 'coaching')),
  source      text not null check (source in ('stripe', 'apple', 'google', 'comp')),
  expires_at  timestamptz,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (org_id, user_id, feature, source),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.client_entitlements');

create policy team_read on public.client_entitlements for select to authenticated using (public.is_team());
create policy self_read on public.client_entitlements for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.client_entitlements from anon, authenticated;

-- ───────────────────────── Helpers ─────────────────────────

-- May the caller use p_feature in their current business? Used by RLS and RPCs.
create function public.has_entitlement(p_feature text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team()
      or not coalesce((select o.paywall from public.organizations o where o.id = public.current_org()), false)
      or exists (select 1 from public.client_entitlements e
                  where e.org_id = public.current_org() and e.user_id = auth.uid()
                    and e.feature in (p_feature, 'premium')
                    and (e.expires_at is null or e.expires_at > now()))
$$;
alter function public.has_entitlement(text) owner to app_definer;

-- A content row with this access: free, or premium and the caller is entitled.
create function public.premium_ok(p_access text, p_feature text) returns boolean
language sql stable set search_path = public as $$
  select p_access = 'free' or public.has_entitlement(p_feature)
$$;

-- ───────────────────────── Gated reads ─────────────────────────

drop policy client_read on public.programs;
create policy client_read on public.programs for select to authenticated
  using (id in (select a.program_id from public.program_assignments a where a.user_id = auth.uid())
         and (access = 'free' or (select public.has_entitlement('programs'))));
-- Workouts follow the programs the client can read (and so do their entries).
drop policy client_read on public.workouts;
create policy client_read on public.workouts for select to authenticated
  using (program_id in (select p.id from public.programs p));

drop policy client_read on public.cycle_guidance;
create policy client_read on public.cycle_guidance for select to authenticated
  using (public.my_role() = 'customer' and (access = 'free' or (select public.has_entitlement('guidance'))));

-- Storage reads follow this policy, so a premium file is locked with its row.
drop policy client_read on public.resources;
create policy client_read on public.resources for select to authenticated
  using (public.my_role() = 'customer'
         and (access = 'free' or (select public.has_entitlement('library')))
         and (audience = 'all'
              or (audience = 'selected' and exists (select 1 from public.resource_shares s
                                                     where s.org_id = resources.org_id and s.resource_id = resources.id
                                                       and s.user_id = auth.uid()))));

-- ───────────────────────── Client RPCs ─────────────────────────

-- The caller's access in their current business: { paywall, programs, guidance, library, classes, coaching }.
create function public.my_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'paywall', coalesce((select o.paywall from public.organizations o where o.id = public.current_org()), false),
    'programs', public.has_entitlement('programs'), 'guidance', public.has_entitlement('guidance'),
    'library', public.has_entitlement('library'), 'classes', public.has_entitlement('classes'),
    'coaching', public.has_entitlement('coaching'))
$$;
alter function public.my_access() owner to app_definer;

-- What the calling client could unlock: premium content they would otherwise see. Titles and descriptions only.
create function public.locked_content()
returns table (kind text, id uuid, title text, detail text, phase text, topic text)
language sql stable security definer set search_path = public as $$
  select 'resource', r.id, r.title, r.description, r.phase, null::text
    from public.resources r
   where r.org_id = public.current_org() and public.my_role() = 'customer' and r.access = 'premium'
     and not public.has_entitlement('library')
     and (r.audience = 'all'
          or (r.audience = 'selected' and exists (select 1 from public.resource_shares s
                                                 where s.org_id = r.org_id and s.resource_id = r.id
                                                   and s.user_id = auth.uid())))
  union all
  select 'guidance', g.id, g.title, null, g.phase, g.topic
    from public.cycle_guidance g
   where g.org_id = public.current_org() and public.my_role() = 'customer' and g.access = 'premium'
     and not public.has_entitlement('guidance')
  union all
  select 'program', p.id, p.name, p.description, null, null
    from public.programs p
   where p.org_id = public.current_org() and public.my_role() = 'customer' and p.access = 'premium'
     and not public.has_entitlement('programs')
     and exists (select 1 from public.program_assignments a
                  where a.org_id = p.org_id and a.program_id = p.id and a.user_id = auth.uid() and a.ended_at is null)
$$;
alter function public.locked_content() owner to app_definer;

-- ───────────────────────── Owner RPCs ─────────────────────────

-- The owner turns paid services on or off for the business. Refusals: owner_only.
create function public.set_paywall(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'owner_only');
  end if;
  update public.organizations set paywall = coalesce(p_on, false) where id = public.current_org();
  return jsonb_build_object('ok', true);
end $$;
alter function public.set_paywall(boolean) owner to app_definer;

-- The owner gives a client a feature for p_days (null = no end); again replaces the end. Refusals: owner_only,
-- invalid, not_found (not a client of the business).
create function public.comp_client(p_client uuid, p_feature text, p_days integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ends timestamptz;
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'owner_only');
  end if;
  if p_feature is null or p_feature not in ('premium', 'programs', 'guidance', 'library', 'classes', 'coaching')
     or p_days not between 1 and 3650 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if not exists (select 1 from public.org_members m
                  where m.org_id = public.current_org() and m.user_id = p_client and m.role = 'customer') then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  v_ends := case when p_days is null then null else now() + make_interval(days => p_days) end;
  insert into public.client_entitlements as e (org_id, user_id, feature, source, expires_at)
  values (public.current_org(), p_client, p_feature, 'comp', v_ends)
  on conflict (org_id, user_id, feature, source) do update set expires_at = excluded.expires_at, updated_at = now()
  where e.org_id = excluded.org_id and e.user_id = excluded.user_id and e.feature = excluded.feature
    and e.source = excluded.source;
  return jsonb_build_object('ok', true, 'expires_at', v_ends);
end $$;
alter function public.comp_client(uuid, text, integer) owner to app_definer;

-- The owner ends a client's comp now. Refusals: owner_only, not_found.
create function public.end_comp(p_client uuid, p_feature text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'owner_only');
  end if;
  delete from public.client_entitlements
   where org_id = public.current_org() and user_id = p_client and feature = p_feature and source = 'comp';
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;
alter function public.end_comp(uuid, text) owner to app_definer;

-- ───────────────────────── Gated RPCs (bodies as before, plus the premium_required refusal) ─────────────────────────

create or replace function public.start_workout(p_workout uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_id   uuid;
  v_access text;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  select w.name, p.access into v_name, v_access from public.workouts w
    join public.programs p on p.org_id = w.org_id and p.id = w.program_id
    join public.program_assignments a on a.program_id = w.program_id
   where w.id = p_workout and a.user_id = auth.uid() and a.ended_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_assigned');
  end if;
  if not public.premium_ok(v_access, 'programs') then
    return jsonb_build_object('ok', false, 'reason', 'premium_required');
  end if;
  select id into v_id from public.workout_sessions
   where user_id = auth.uid() and workout_id = p_workout and completed_at is null
   order by started_at desc limit 1;
  if found then
    return jsonb_build_object('ok', true, 'session_id', v_id, 'resumed', true);
  end if;
  insert into public.workout_sessions (user_id, workout_id, workout_name)
  values (auth.uid(), p_workout, v_name) returning id into v_id;
  return jsonb_build_object('ok', true, 'session_id', v_id, 'resumed', false);
end $$;

create or replace function public.log_set(p_session uuid, p_entry uuid, p_set_no integer, p_reps integer,
                               p_load_kg numeric, p_seconds integer, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_workout   uuid;
  v_done_at   timestamptz;
  v_exercise  uuid;
  v_field     text;
begin
  select workout_id, completed_at into v_workout, v_done_at from public.workout_sessions
   where id = p_session and user_id = auth.uid();
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_done_at is not null then return jsonb_build_object('ok', false, 'reason', 'finished'); end if;
  select exercise_id into v_exercise from public.workout_exercises where id = p_entry and workout_id = v_workout;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if not exists (select 1 from public.workouts w join public.programs p on p.org_id = w.org_id and p.id = w.program_id
                  where w.id = v_workout and public.premium_ok(p.access, 'programs')) then
    return jsonb_build_object('ok', false, 'reason', 'premium_required');
  end if;

  begin
    insert into public.set_logs as l (session_id, workout_exercise_id, exercise_id, set_no, reps, load_kg, seconds, done)
    values (p_session, p_entry, v_exercise, p_set_no, p_reps, p_load_kg, p_seconds, coalesce(p_done, false))
    on conflict (session_id, workout_exercise_id, set_no) do update set
      reps = excluded.reps, load_kg = excluded.load_kg, seconds = excluded.seconds, done = excluded.done,
      logged_at = now()
    where l.session_id = excluded.session_id and l.workout_exercise_id = excluded.workout_exercise_id
      and l.set_no = excluded.set_no;
  exception when check_violation or numeric_value_out_of_range then
    get stacked diagnostics v_field = constraint_name;
    return jsonb_build_object('ok', false, 'reason', 'invalid',
                              'field', coalesce(nullif(regexp_replace(v_field, '^set_logs_(.*)_check$', '\1'), ''), 'set'));
  end;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.book_class(p_class uuid) returns jsonb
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
  if not public.premium_ok(v.access, 'classes') then
    return jsonb_build_object('ok', false, 'reason', 'premium_required');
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

create or replace function public.submit_check_in(p_energy integer, p_sleep integer, p_stress integer, p_mood integer,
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
  if not public.has_entitlement('coaching') then
    return jsonb_build_object('ok', false, 'reason', 'premium_required');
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

create or replace function public.send_message(p_client uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_client uuid;
  v_id     uuid;
begin
  if public.my_role() = 'customer' then
    if p_client is not null and p_client <> auth.uid() then
      return jsonb_build_object('ok', false, 'reason', 'not_allowed');
    end if;
    if not public.has_entitlement('coaching') then
      return jsonb_build_object('ok', false, 'reason', 'premium_required');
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

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.has_entitlement(text), public.premium_ok(text, text), public.my_access(),
  public.locked_content(), public.set_paywall(boolean), public.comp_client(uuid, text, integer), public.end_comp(uuid, text)
  from public, anon;
grant  execute on function public.has_entitlement(text), public.premium_ok(text, text), public.my_access(),
  public.locked_content(), public.set_paywall(boolean), public.comp_client(uuid, text, integer), public.end_comp(uuid, text)
  to authenticated;
