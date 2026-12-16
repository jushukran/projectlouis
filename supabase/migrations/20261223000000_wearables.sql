-- Phase 8 (Wearables): a client's Apple Health (Apple Watch) or Android Health Connect data, read on the phone and
-- uploaded by the app (native build only). Free: no entitlement is checked.
--
--  * activities gets two sources, apple_health and health_connect, with the device's sample id as external_id
--    (unique per client membership and source, so a re-sync never duplicates). A health workout starting within
--    5 minutes of a manual/gps activity of the same client is skipped (the same session, already logged).
--  * health_days: one row per client membership, source and LOCAL date: steps, resting heart rate, HRV (SDNN on
--    Apple, RMSSD on Android, ms) and sleep minutes. RPC only (import_health upserts; a missing value keeps the
--    stored one; clear_health_days). The team reads them unless the client turned share_health off (RLS).
--  * activity_settings gets share_health (on by default; no row = on), set by set_health_sharing.

alter table public.activities drop constraint activities_source_check;
alter table public.activities add constraint activities_source_check
  check (source in ('manual', 'gps', 'apple_health', 'health_connect'));
alter table public.activities add column external_id text check (length(external_id) between 1 and 200);
alter table public.activities add constraint activities_external_id_source_check
  check ((source in ('manual', 'gps')) = (external_id is null));
alter table public.activities add constraint activities_external_unique unique (org_id, user_id, source, external_id);

alter table public.activity_settings add column share_health boolean not null default true;

create table public.health_days (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  user_id     uuid not null,
  source      text not null check (source in ('apple_health', 'health_connect')),
  day         date not null,
  steps       integer check (steps between 0 and 200000),
  resting_hr  smallint check (resting_hr between 20 and 250),
  hrv_ms      numeric(5, 1) check (hrv_ms between 1 and 500),
  sleep_min   smallint check (sleep_min between 0 and 1440),
  updated_at  timestamptz not null default now(),
  unique (org_id, user_id, source, day),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.health_days');

-- ───────────────────────── Policies ─────────────────────────

create policy self_read on public.health_days for select to authenticated using (user_id = auth.uid());
create policy team_read on public.health_days for select to authenticated
  using (public.is_team()
         and not exists (select 1 from public.activity_settings s
                          where s.org_id = health_days.org_id and s.user_id = health_days.user_id
                            and not s.share_health));
revoke insert, update, delete on public.health_days from anon, authenticated;

-- ───────────────────────── RPCs ─────────────────────────

-- The client uploads what the phone read: p_workouts [{id, type, started_at, duration_s, distance_m?}] and
-- p_days [{day, steps?, resting_hr?, hrv_ms?, sleep_min?}]. Items that fail a check are skipped and counted (one
-- odd sample must not block every later sync). Refusals: not_client, invalid (+ field: source, workouts, days).
create function public.import_health(p_source text, p_workouts jsonb, p_days jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_org      uuid := public.current_org();
  v_item     jsonb;
  v_start    timestamptz;
  v_dur      integer;
  v_dist     integer;
  v_day      date;
  v_n        integer;
  v_added    integer := 0;
  v_same     integer := 0;
  v_days     integer := 0;
  v_skipped  integer := 0;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if p_source is null or p_source not in ('apple_health', 'health_connect') then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'source');
  end if;
  if jsonb_typeof(coalesce(p_workouts, '[]')) <> 'array' or jsonb_array_length(coalesce(p_workouts, '[]')) > 500 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'workouts');
  end if;
  if jsonb_typeof(coalesce(p_days, '[]')) <> 'array' or jsonb_array_length(coalesce(p_days, '[]')) > 400 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'days');
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_workouts, '[]')) loop
    begin
      if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item -> 'id') is distinct from 'string'
         or jsonb_typeof(v_item -> 'type') is distinct from 'string' or jsonb_typeof(v_item -> 'started_at') is distinct from 'string'
         or jsonb_typeof(v_item -> 'duration_s') is distinct from 'number'
         or jsonb_typeof(coalesce(v_item -> 'distance_m', 'null')) not in ('number', 'null') then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      v_start := (v_item ->> 'started_at')::timestamptz;
      v_dur := round((v_item ->> 'duration_s')::numeric);
      v_dist := round((v_item ->> 'distance_m')::numeric);
      if length(v_item ->> 'id') not between 1 and 200
         or (v_item ->> 'type') not in ('run', 'walk', 'hike', 'ride', 'swim', 'yoga', 'strength', 'other')
         or v_dur not between 1 and 86400
         or v_start < now() - interval '1 year'
         or v_start + make_interval(secs => v_dur) > now() + interval '5 minutes'
         or (v_dist is not null and (v_dist not between 0 and 1000000 or v_dist > v_dur * 50)) then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      if exists (select 1 from public.activities a
                  where a.org_id = v_org and a.user_id = auth.uid() and a.source in ('manual', 'gps')
                    and a.started_at between v_start - interval '5 minutes' and v_start + interval '5 minutes') then
        v_same := v_same + 1;
        continue;
      end if;
      insert into public.activities (org_id, user_id, type, source, external_id, started_at, duration_s, distance_m)
      values (v_org, auth.uid(), v_item ->> 'type', p_source, v_item ->> 'id', v_start, v_dur, v_dist)
      on conflict (org_id, user_id, source, external_id) do nothing;
      get diagnostics v_n = row_count;
      v_added := v_added + v_n;
    exception when data_exception then
      v_skipped := v_skipped + 1;
    end;
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_days, '[]')) loop
    begin
      if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item -> 'day') is distinct from 'string'
         or (v_item ->> 'day') !~ '^\d{4}-\d{2}-\d{2}$'
         or jsonb_typeof(coalesce(v_item -> 'steps', 'null')) not in ('number', 'null')
         or jsonb_typeof(coalesce(v_item -> 'resting_hr', 'null')) not in ('number', 'null')
         or jsonb_typeof(coalesce(v_item -> 'hrv_ms', 'null')) not in ('number', 'null')
         or jsonb_typeof(coalesce(v_item -> 'sleep_min', 'null')) not in ('number', 'null')
         or coalesce(v_item -> 'steps', v_item -> 'resting_hr', v_item -> 'hrv_ms', v_item -> 'sleep_min',
                     'null') = 'null' then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      v_day := (v_item ->> 'day')::date;
      if v_day not between (now() - interval '1 year')::date and (now() + interval '1 day')::date
         or round((v_item ->> 'steps')::numeric) not between 0 and 200000
         or round((v_item ->> 'resting_hr')::numeric) not between 20 and 250
         or round((v_item ->> 'hrv_ms')::numeric, 1) not between 1 and 500
         or round((v_item ->> 'sleep_min')::numeric) not between 0 and 1440 then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      insert into public.health_days as d (org_id, user_id, source, day, steps, resting_hr, hrv_ms, sleep_min)
      values (v_org, auth.uid(), p_source, v_day, round((v_item ->> 'steps')::numeric),
              round((v_item ->> 'resting_hr')::numeric), round((v_item ->> 'hrv_ms')::numeric, 1),
              round((v_item ->> 'sleep_min')::numeric))
      on conflict (org_id, user_id, source, day) do update
        set steps = coalesce(excluded.steps, d.steps), resting_hr = coalesce(excluded.resting_hr, d.resting_hr),
            hrv_ms = coalesce(excluded.hrv_ms, d.hrv_ms), sleep_min = coalesce(excluded.sleep_min, d.sleep_min),
            updated_at = now()
        where d.org_id = excluded.org_id and d.user_id = excluded.user_id;
      v_days := v_days + 1;
    exception when data_exception then
      v_skipped := v_skipped + 1;
    end;
  end loop;

  return jsonb_build_object('ok', true, 'workouts', v_added, 'already_logged', v_same, 'days', v_days,
                            'skipped', v_skipped);
end $$;
alter function public.import_health(text, jsonb, jsonb) owner to app_definer;

-- The client shows (or hides) their daily health numbers to the team. Refusals: not_client.
create function public.set_health_sharing(p_share boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  insert into public.activity_settings as s (org_id, user_id, share_health)
  values (public.current_org(), auth.uid(), coalesce(p_share, true))
  on conflict (org_id, user_id) do update set share_health = excluded.share_health, updated_at = now()
  where s.org_id = excluded.org_id and s.user_id = excluded.user_id;
  return jsonb_build_object('ok', true);
end $$;
alter function public.set_health_sharing(boolean) owner to app_definer;

-- The client removes every daily health row they uploaded (imported workouts stay; delete_activity removes one).
-- Refusals: not_client.
create function public.clear_health_days() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  delete from public.health_days where org_id = public.current_org() and user_id = auth.uid();
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'deleted', v_n);
end $$;
alter function public.clear_health_days() owner to app_definer;

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.import_health(text, jsonb, jsonb), public.set_health_sharing(boolean),
  public.clear_health_days() from public, anon;
grant  execute on function public.import_health(text, jsonb, jsonb), public.set_health_sharing(boolean),
  public.clear_health_days() to authenticated;
