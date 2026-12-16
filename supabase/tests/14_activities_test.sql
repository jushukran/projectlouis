-- Activities: logging (manual and GPS with a route), server-side validation of times and values, RPC-only writes,
-- the team reads totals always and routes only while the client shares them, deleting, the distance challenge
-- metric, and that tracking stays free behind the paywall.
-- Fixture: alpha has owner@a / staff@a / cust@a / free@a (Fran Free, a client since 10, no entitlements);
-- 03 cleared its activities.

create temp table ids (k text primary key, v uuid);
grant select, insert, update on ids to authenticated;
insert into ids values ('free', pg_temp.uid('free@a.test'));

-- ───────────────────────── Logging and validation ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.log_activity('walk', 'manual', now() - interval '2 hours', 2700, 3200, ' Park loop ', null) ->> 'ok')::boolean,
  'a client logs a walk by hand');
select pg_temp.check((select note = 'Park loop' and source = 'manual' and created_at > now() - interval '1 minute'
                        from public.activities where type = 'walk'),
  'the note is trimmed; the server stamps created_at');
select pg_temp.check((public.log_activity('yoga', 'manual', now() - interval '1 day', 3600, null, null, null) ->> 'ok')::boolean,
  'an activity without a distance (yoga)');
select pg_temp.check(public.log_activity('run', 'manual', now() + interval '1 hour', 600, null, null, null) ->> 'field' = 'started_at',
  'a start in the future is refused');
select pg_temp.check(public.log_activity('run', 'manual', now() - interval '5 minutes', 3600, null, null, null) ->> 'field' = 'started_at',
  'an activity ending in the future is refused');
select pg_temp.check(public.log_activity('run', 'manual', now() - interval '400 days', 600, null, null, null) ->> 'field' = 'started_at',
  'an activity over a year old is refused');
select pg_temp.check(public.log_activity('run', 'manual', now() - interval '1 hour', 0, null, null, null) ->> 'field' = 'duration'
                 and public.log_activity('run', 'manual', now() - interval '3 days', 90000, null, null, null) ->> 'field' = 'duration',
  'duration must be 1 s to 24 h');
select pg_temp.check(public.log_activity('run', 'manual', now() - interval '1 hour', 600, 60000, null, null) ->> 'field' = 'distance'
                 and public.log_activity('run', 'manual', now() - interval '1 hour', 600, -1, null, null) ->> 'field' = 'distance',
  'an impossible speed (60 km in 10 min) or a negative distance is refused');
select pg_temp.check(public.log_activity('skate', 'manual', now() - interval '1 hour', 600, null, null, null) ->> 'field' = 'type'
                 and public.log_activity('run', 'strava', now() - interval '1 hour', 600, null, null, null) ->> 'field' = 'source'
                 and public.log_activity('run', 'manual', now() - interval '1 hour', 600, null, repeat('x', 301), null) ->> 'field' = 'note',
  'unknown types and sources, and long notes, are refused');
select pg_temp.check(public.log_activity('run', 'manual', now() - interval '1 hour', 600, 1000, null, '_p~iF~ps|U') ->> 'field' = 'route'
                 and public.log_activity('run', 'gps', now() - interval '1 hour', 600, 1000, null, 'abc def') ->> 'field' = 'route',
  'a route only on a GPS activity, and only polyline characters');
select pg_temp.check((select count(*) from public.activities) = 2, 'refusals stored nothing');
select pg_temp.expect_error($$insert into public.activities (org_id, user_id, type, source, started_at, duration_s)
                              values (public.current_org(), auth.uid(), 'run', 'manual', now(), 60)$$,
  'a client can''t insert an activity directly');
select pg_temp.expect_error($$update public.activities set distance_m = 99999 where type = 'walk'$$,
  'nor change one');
select pg_temp.check((public.log_activity('run', 'gps', now() - interval '40 minutes', 1800, 5000, null, '_p~iF~ps|U_ulLnnqC') ->> 'ok')::boolean,
  'a client uploads a GPS run with its route');
insert into ids select 'run', id from public.activities where type = 'run';
select pg_temp.check((select count(*) from public.activity_routes) = 1, 'and reads its route');
reset role;

-- ───────────────────────── Who sees what ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.activities where user_id = (select v from ids where k = 'free')) = 3,
  'the team sees a client''s activity totals');
select pg_temp.check(not exists (select 1 from public.activity_routes), 'but not routes the client hasn''t shared');
select pg_temp.check(public.log_activity('run', 'manual', now() - interval '1 hour', 600, null, null, null) ->> 'reason' = 'not_client'
                 and public.set_activity_sharing(true) ->> 'reason' = 'not_client'
                 and public.delete_activity((select v from ids where k = 'run')) ->> 'reason' = 'not_client',
  'the team can''t log, share or delete activities');
select pg_temp.expect_error(format($$delete from public.activities where id = %L$$, (select v from ids where k = 'run')),
  'nor delete one directly');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.activities) and not exists (select 1 from public.activity_routes),
  'another client of the same business sees none of them');
select pg_temp.check(public.delete_activity((select v from ids where k = 'run')) ->> 'reason' = 'not_found',
  'nor deletes one');
reset role;

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.set_activity_sharing(true) ->> 'ok')::boolean, 'the client shares routes');
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.activity_routes) = 1
                 and (select share_routes from public.activity_settings where user_id = (select v from ids where k = 'free')),
  'now the team reads the route and the setting');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.set_activity_sharing(false) ->> 'ok')::boolean
                 and (select count(*) from public.activity_settings) = 1, 'the client stops sharing (one settings row)');
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.activity_routes), 'and the route is hidden from the team again');
reset role;

-- ───────────────────────── Distance challenge ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
insert into public.challenges (title, metric, starts_on, ends_on, audience)
values ('Move 50 km', 'distance', public.org_today(), public.org_today() + 6, 'all');
insert into ids select 'km', id from public.challenges where title = 'Move 50 km';
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.join_challenge((select v from ids where k = 'km')) ->> 'ok')::boolean, 'a client joins a distance challenge');
select pg_temp.check(public.tick_challenge((select v from ids where k = 'km')) ->> 'reason' = 'not_habit', 'distance counts itself');
select pg_temp.check((public.log_activity('ride', 'manual', now() - interval '3 days', 3600, 20000, null, null) ->> 'ok')::boolean,
  'a ride before the challenge started');
reset role;
-- Today's activities, in the business's timezone, count: the 3.2 km walk (2 hours ago) only when it was still today.
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((select score from public.challenge_leaderboard((select v from ids where k = 'km')) where is_me)
                   = (select sum(distance_m) from public.activities
                       where (started_at at time zone coalesce((select timezone from public.organizations where id = public.current_org()), 'UTC'))::date >= public.org_today()),
  'the score is the metres of activities since the start (the ride before it doesn''t count)');
select pg_temp.check((select score from public.challenge_leaderboard((select v from ids where k = 'km')) where is_me) >= 5000,
  'the 5 km run of 40 minutes ago counts');
reset role;

-- ───────────────────────── Free behind the paywall ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.set_paywall(true) ->> 'ok')::boolean, 'the owner turns the paywall on');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(not (public.my_access() ->> 'programs')::boolean
                 and (public.log_activity('swim', 'manual', now() - interval '1 hour', 1800, 1500, null, null) ->> 'ok')::boolean,
  'a client without premium still logs activities');
select pg_temp.check((select count(*) from public.activities) = 5, 'and reads them');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.set_paywall(false) ->> 'ok')::boolean, 'paywall off again');
reset role;

-- ───────────────────────── Deleting ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.delete_activity((select v from ids where k = 'run')) ->> 'ok')::boolean, 'the client deletes their run');
select pg_temp.check(not exists (select 1 from public.activity_routes), 'its route goes with it');
select pg_temp.check(public.delete_activity((select v from ids where k = 'run')) ->> 'reason' = 'not_found', 'deleting again: not_found');
reset role;

-- Later files start clean.
delete from public.activities where org_id = pg_temp.org('alpha');
delete from public.activity_settings where org_id = pg_temp.org('alpha');
delete from public.challenges where id = (select v from ids where k = 'km');

\echo 'ALL ACTIVITY CHECKS PASSED'
