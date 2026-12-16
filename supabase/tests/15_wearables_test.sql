-- Wearables: importing Apple Health / Health Connect workouts (deduped by sample id, skipped when already logged in
-- the app) and daily health numbers (upserted, a missing value keeps the stored one), per-item validation, RPC-only
-- writes, the team reads days unless the client stops sharing, clearing, and that it stays free behind the paywall.
-- Fixture: alpha has owner@a / staff@a / cust@a / free@a (Fran Free, a client since 10, no entitlements);
-- 03 and 14 cleared their activities and health days.

create temp table ids (k text primary key, v uuid);
grant select, insert, update on ids to authenticated;
insert into ids values ('free', pg_temp.uid('free@a.test'));

-- ───────────────────────── Importing workouts ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.log_activity('run', 'gps', now() - interval '2 hours', 1800, 5000, null, null) ->> 'ok')::boolean,
  'a client records a run in the app');
create temp table r1 as
select public.import_health('apple_health', jsonb_build_array(
  jsonb_build_object('id', 'A1', 'type', 'walk', 'started_at', now() - interval '1 day', 'duration_s', 1800.4, 'distance_m', 2400.6),
  jsonb_build_object('id', 'A2', 'type', 'yoga', 'started_at', now() - interval '2 days', 'duration_s', 3600),
  jsonb_build_object('id', 'A3', 'type', 'run', 'started_at', now() - interval '2 hours' + interval '2 minutes', 'duration_s', 1700),
  jsonb_build_object('id', 'B1', 'type', 'skate', 'started_at', now() - interval '1 day', 'duration_s', 600),
  jsonb_build_object('id', 'B2', 'type', 'run', 'started_at', now() + interval '1 hour', 'duration_s', 600),
  jsonb_build_object('id', 'B3', 'type', 'run', 'started_at', now() - interval '2 years', 'duration_s', 600),
  jsonb_build_object('id', 'B4', 'type', 'run', 'started_at', now() - interval '1 day', 'duration_s', 600, 'distance_m', 60000),
  jsonb_build_object('id', 'B5', 'type', 'run', 'started_at', 'not a time', 'duration_s', 600),
  jsonb_build_object('type', 'run', 'started_at', now() - interval '1 day', 'duration_s', 600),
  jsonb_build_object('id', 'B7', 'type', 'run', 'started_at', now() - interval '1 day', 'duration_s', '600'),
  '"junk"'::jsonb), '[]') as r;
select pg_temp.check((select r ->> 'ok' = 'true' and r ->> 'workouts' = '2' and r ->> 'already_logged' = '1'
                        and r ->> 'skipped' = '8' from r1),
  'two new workouts; the run already recorded in the app is skipped; 8 bad items are skipped, not fatal');
select pg_temp.check((select count(*) from public.activities where source = 'apple_health') = 2
                 and (select duration_s = 1800 and distance_m = 2401 and external_id = 'A1' and created_at > now() - interval '1 minute'
                        from public.activities where external_id = 'A1'),
  'stored rounded, with the sample id; the server stamps created_at');
create temp table r2 as
select public.import_health('apple_health', jsonb_build_array(
  jsonb_build_object('id', 'A1', 'type', 'walk', 'started_at', now() - interval '1 day', 'duration_s', 1800)), null) as r;
select pg_temp.check((select r ->> 'workouts' = '0' from r2) and (select count(*) from public.activities) = 3,
  'a re-sync adds no duplicate');
create temp table r3 as
select public.import_health('health_connect', jsonb_build_array(
  jsonb_build_object('id', 'A1', 'type', 'walk', 'started_at', now() - interval '3 days', 'duration_s', 900)), null) as r;
select pg_temp.check((select r ->> 'workouts' = '1' from r3), 'the same id from the other source is another workout');
select pg_temp.check(public.import_health('strava', '[]', '[]') ->> 'field' = 'source'
                 and public.import_health('apple_health', '{}', '[]') ->> 'field' = 'workouts'
                 and public.import_health('apple_health', (select jsonb_agg(jsonb_build_object('id', g)) from generate_series(1, 501) g), '[]') ->> 'field' = 'workouts'
                 and public.import_health('apple_health', '[]', '"x"') ->> 'field' = 'days',
  'unknown sources, non-arrays and batches over 500 are refused');
select pg_temp.check(public.log_activity('run', 'apple_health', now() - interval '1 hour', 600, null, null, null) ->> 'field' = 'source',
  'log_activity still takes only manual and gps');
select pg_temp.expect_error($$insert into public.activities (org_id, user_id, type, source, external_id, started_at, duration_s)
                              values (public.current_org(), auth.uid(), 'run', 'apple_health', 'X', now() - interval '1 hour', 60)$$,
  'a client can''t insert an imported workout directly');
reset role;
select pg_temp.expect_error($$insert into public.activities (org_id, user_id, type, source, started_at, duration_s)
                              values (pg_temp.org('alpha'), pg_temp.uid('free@a.test'), 'run', 'apple_health', now() - interval '1 hour', 60)$$,
  'a health workout without an external id is refused by the table');

-- ───────────────────────── Daily numbers ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
create temp table r4 as
select public.import_health('apple_health', '[]', jsonb_build_array(
  jsonb_build_object('day', current_date, 'steps', 4200, 'resting_hr', 58, 'hrv_ms', 41.26, 'sleep_min', 455),
  jsonb_build_object('day', current_date - 1, 'steps', 10500.4),
  jsonb_build_object('day', current_date - 2),
  jsonb_build_object('day', current_date + 5, 'steps', 1),
  jsonb_build_object('day', current_date - 500, 'steps', 1),
  jsonb_build_object('day', current_date, 'steps', 300000),
  jsonb_build_object('day', current_date, 'resting_hr', 5),
  jsonb_build_object('day', current_date, 'sleep_min', 2000),
  jsonb_build_object('day', '2026-02-30', 'steps', 1),
  jsonb_build_object('day', 'today', 'steps', 1),
  jsonb_build_object('day', current_date, 'steps', 'many'))) as r;
select pg_temp.check((select r ->> 'days' = '2' and r ->> 'skipped' = '9' from r4),
  'two days stored; empty, out-of-range, future, too-old and malformed days skipped');
select pg_temp.check((select steps = 4200 and resting_hr = 58 and hrv_ms = 41.3 and sleep_min = 455
                        from public.health_days where day = current_date)
                 and (select steps = 10500 and resting_hr is null from public.health_days where day = current_date - 1),
  'values stored (HRV to 0.1 ms, steps rounded)');
create temp table r5 as
select public.import_health('apple_health', '[]', jsonb_build_array(
  jsonb_build_object('day', current_date, 'steps', 6100, 'sleep_min', null))) as r;
select pg_temp.check((select count(*) from public.health_days) = 2
                 and (select steps = 6100 and sleep_min = 455 and resting_hr = 58 from public.health_days where day = current_date),
  'a later sync updates the day; a missing value keeps the stored one');
select pg_temp.expect_error($$insert into public.health_days (org_id, user_id, source, day, steps)
                              values (public.current_org(), auth.uid(), 'apple_health', current_date - 3, 1)$$,
  'a client can''t insert a health day directly');
select pg_temp.expect_error($$update public.health_days set steps = 99999 where day = current_date$$, 'nor change one');
reset role;

-- ───────────────────────── Who sees what ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.health_days where user_id = (select v from ids where k = 'free')) = 2
                 and (select count(*) from public.activities where user_id = (select v from ids where k = 'free')) = 4,
  'the team sees the client''s days (shared by default, no settings row) and imported workouts');
select pg_temp.check(public.import_health('apple_health', '[]', '[]') ->> 'reason' = 'not_client'
                 and public.set_health_sharing(false) ->> 'reason' = 'not_client'
                 and public.clear_health_days() ->> 'reason' = 'not_client',
  'the team can''t import, change sharing or clear');
reset role;
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.health_days), 'another client of the same business sees none');
reset role;

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.set_health_sharing(false) ->> 'ok')::boolean, 'the client turns health sharing off');
select pg_temp.check((select not share_health and not share_routes from public.activity_settings),
  'the client stops sharing health numbers (routes stay unshared)');
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.health_days)
                 and (select count(*) from public.activities where user_id = (select v from ids where k = 'free')) = 4,
  'the team no longer sees the days; workouts stay visible like any activity');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.set_activity_sharing(true) ->> 'ok')::boolean, 'the client shares routes');
select pg_temp.check((select share_routes and not share_health from public.activity_settings),
  'sharing routes leaves health sharing alone');
select pg_temp.check((public.set_health_sharing(true) ->> 'ok')::boolean, 'and sharing again');
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.health_days) = 2, 'the team sees the days again');
reset role;

-- ───────────────────────── Free behind the paywall ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.set_paywall(true) ->> 'ok')::boolean, 'the owner turns the paywall on');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(not (public.my_access() ->> 'programs')::boolean
                 and (public.import_health('health_connect', '[]',
                        jsonb_build_array(jsonb_build_object('day', current_date, 'steps', 900))) ->> 'days')::int = 1,
  'a client without premium still imports');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.set_paywall(false) ->> 'ok')::boolean, 'paywall off again');
reset role;

-- ───────────────────────── Clearing ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.clear_health_days() ->> 'deleted')::int = 3, 'the client clears their health days (both sources)');
select pg_temp.check(not exists (select 1 from public.health_days) and (select count(*) from public.activities) = 4,
  'imported workouts stay');
select pg_temp.check((public.delete_activity((select id from public.activities where external_id = 'A2')) ->> 'ok')::boolean,
  'and one is deleted like any activity');
reset role;

-- Later files start clean.
delete from public.activities where org_id = pg_temp.org('alpha');
delete from public.activity_settings where org_id = pg_temp.org('alpha');
delete from public.health_days where org_id = pg_temp.org('alpha');

\echo 'ALL WEARABLES CHECKS PASSED'
