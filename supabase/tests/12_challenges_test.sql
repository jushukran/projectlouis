-- Challenges: drafts and audiences, joining and leaving, daily habit ticks (server date, within the dates), the
-- three metrics, the leaderboard (names for clients vs team, the opt-out) and the end of a challenge.
-- Fixture: alpha has owner@a / staff@a / cust@a (Cara Customer) / free@a (Fran Free, a client since 10); 03 left a
-- habit challenge 'Challenge a' that cust@a joined and ticked.

create temp table ids (k text primary key, v uuid);
grant select, insert, update on ids to authenticated;
insert into ids values ('cust', pg_temp.uid('cust@a.test')), ('free', pg_temp.uid('free@a.test'));

-- ───────────────────────── Drafts and audiences ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
insert into public.challenges (title, metric, starts_on, ends_on, created_at)
values ('Water daily', 'habit', public.org_today() - 1, public.org_today() + 5, '2000-01-01');
insert into ids select 'water', id from public.challenges where title = 'Water daily';
select pg_temp.check((select audience = 'draft' and created_at > '2001-01-01' from public.challenges where title = 'Water daily'),
  'the coach creates a draft; the server stamps the time');
select pg_temp.expect_error($$insert into public.challenges (title, metric, starts_on, ends_on) values ('Back', 'habit', current_date, current_date - 1)$$,
  'a challenge can''t end before it starts');
select pg_temp.expect_error($$insert into public.challenges (title, metric, starts_on, ends_on) values ('Steps', 'steps', current_date, current_date)$$,
  'only the three metrics');
select pg_temp.check(public.join_challenge((select v from ids where k = 'water')) ->> 'reason' = 'not_client',
  'the team can''t join a challenge');
reset role;

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.challenges where title = 'Water daily'), 'a client doesn''t see a draft');
select pg_temp.check(public.join_challenge((select v from ids where k = 'water')) ->> 'reason' = 'not_found', 'nor join it');
select pg_temp.expect_error($$insert into public.challenges (title, metric, starts_on, ends_on) values ('Mine', 'habit', current_date, current_date)$$,
  'a client can''t create a challenge');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
update public.challenges set audience = 'selected' where title = 'Water daily';
insert into public.challenge_shares (challenge_id, user_id) values ((select v from ids where k = 'water'), (select v from ids where k = 'free'));
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.challenges where title = 'Water daily')
                 and public.join_challenge((select v from ids where k = 'water')) ->> 'reason' = 'not_found'
                 and not exists (select 1 from public.challenge_leaderboard((select v from ids where k = 'water'))),
  'a client not selected neither sees, joins nor reads the leaderboard of a selected challenge');
reset role;

-- ───────────────────────── Joining and ticking ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(exists (select 1 from public.challenges where title = 'Water daily'), 'a selected client sees it');
select pg_temp.check((public.join_challenge((select v from ids where k = 'water')) ->> 'ok')::boolean, 'and joins');
select pg_temp.check((public.join_challenge((select v from ids where k = 'water')) ->> 'already')::boolean, 'joining again is ok');
select pg_temp.check((public.tick_challenge((select v from ids where k = 'water')) ->> 'day')::date = public.org_today(),
  'a tick is for today in the business''s timezone');
select pg_temp.check((public.tick_challenge((select v from ids where k = 'water')) ->> 'already')::boolean, 'once a day');
select pg_temp.check((select count(*) from public.challenge_ticks) = 1, 'one tick stored');
select pg_temp.expect_error(format($$insert into public.challenge_ticks (challenge_id, user_id, day) values (%L, auth.uid(), current_date - 1)$$,
                                   (select v from ids where k = 'water')), 'no direct ticks (no back-filling days)');
select pg_temp.expect_error(format($$insert into public.challenge_participants (challenge_id, user_id) values (%L, %L)$$,
                                   (select v from ids where k = 'water'), (select v from ids where k = 'cust')), 'no direct joins');
select pg_temp.expect_error($$update public.leaderboard_privacy set hide_name = true where true$$, 'no direct privacy writes');
reset role;

-- Not started yet, other metrics.
select pg_temp.act_as('owner@a.test');
set role authenticated;
insert into public.challenges (title, metric, starts_on, ends_on, audience) values
  ('Later habit', 'habit', public.org_today() + 2, public.org_today() + 9, 'all'),
  ('Move more', 'workouts', public.org_today(), public.org_today() + 6, 'all'),
  ('Check in', 'check_ins', public.org_today(), public.org_today() + 30, 'all');
insert into ids select 'later', id from public.challenges where title = 'Later habit';
insert into ids select 'move', id from public.challenges where title = 'Move more';
insert into ids select 'checkin', id from public.challenges where title = 'Check in';
reset role;

select pg_temp.act_as('free@a.test');
set role authenticated;
select public.join_challenge((select v from ids where k = 'later'));
select pg_temp.check(public.tick_challenge((select v from ids where k = 'later')) ->> 'reason' = 'not_started', 'no tick before the start');
select public.join_challenge((select v from ids where k = 'move'));
select public.join_challenge((select v from ids where k = 'checkin'));
select pg_temp.check(public.tick_challenge((select v from ids where k = 'move')) ->> 'reason' = 'not_habit', 'no ticks on a workouts challenge');
select pg_temp.check(public.tick_challenge(gen_random_uuid()) ->> 'reason' = 'not_found', 'an unknown challenge is not_found');
reset role;
select pg_temp.act_as('cust@a.test');
set role authenticated;
select public.join_challenge((select v from ids where k = 'move'));
select pg_temp.check(public.tick_challenge((select v from ids where k = 'water')) ->> 'reason' = 'not_found',
  'a client can''t tick a challenge they haven''t joined');
reset role;

-- Workouts: Fran completes two today and one long before the start (not counted); Cara none.
insert into public.workout_sessions (org_id, user_id, workout_name, started_at, completed_at)
select pg_temp.org('alpha'), (select v from ids where k = 'free'), 'Test', t, t
  from unnest(array[now(), now(), now() - interval '20 days']) t;

-- ───────────────────────── Leaderboard ─────────────────────────

select pg_temp.act_as('cust@a.test');
set role authenticated;
create temp table lb as select * from public.challenge_leaderboard((select v from ids where k = 'move'));
reset role;
select pg_temp.check((select array_agg(rank || ':' || name || ':' || score || ':' || is_me order by rank, name) from lb)
                   = array['1:Fran:2:false', '2:Cara:0:true'], 'workouts count from the start date, ranked, first names');
select pg_temp.check(not exists (select 1 from lb where user_id is not null), 'a client gets no user ids');
drop table lb;

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((select score from public.challenge_leaderboard((select v from ids where k = 'water')) where is_me) = 1,
  'ticks score a habit challenge');
select pg_temp.check((select score from public.challenge_leaderboard((select v from ids where k = 'checkin')) where is_me)
                   = (select count(*) from public.check_ins
                       where (submitted_at at time zone (select timezone from public.organizations where id = public.current_org()))::date
                             >= public.org_today()), 'check-ins score a check-in challenge');
select pg_temp.check((public.set_leaderboard_privacy(true) ->> 'ok')::boolean, 'a client hides their name');
select pg_temp.check((select name from public.challenge_leaderboard((select v from ids where k = 'move')) where is_me) = 'Fran',
  'they still see their own name');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((select name from public.challenge_leaderboard((select v from ids where k = 'move')) where not is_me) = 'A member',
  'other clients see "A member"');
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select array_agg(name || ':' || (user_id is not null) order by name)
                        from public.challenge_leaderboard((select v from ids where k = 'move'))) = array['Cara Customer:true', 'Fran Free:true'],
  'the team sees full names and ids, hidden or not');
select pg_temp.check((select count(*) from public.challenge_participants where challenge_id = (select v from ids where k = 'move')) = 2
                 and (select hide_name from public.leaderboard_privacy where user_id = (select v from ids where k = 'free')),
  'the team sees who joined and the opt-out');
select pg_temp.check(public.set_leaderboard_privacy(true) ->> 'reason' = 'not_client', 'only clients have a privacy setting');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select public.set_leaderboard_privacy(false);
reset role;

-- ───────────────────────── Leaving and the end ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.leave_challenge((select v from ids where k = 'water')) ->> 'ok')::boolean, 'a client leaves');
select pg_temp.check(not exists (select 1 from public.challenge_ticks where challenge_id = (select v from ids where k = 'water')),
  'leaving removes the participant and their ticks');
select pg_temp.check(public.leave_challenge((select v from ids where k = 'water')) ->> 'reason' = 'not_found', 'leaving twice is not_found');
select public.join_challenge((select v from ids where k = 'water'));
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
update public.challenges set starts_on = public.org_today() - 10, ends_on = public.org_today() - 1
 where id in ((select v from ids where k = 'water'), (select v from ids where k = 'move'));
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(public.tick_challenge((select v from ids where k = 'water')) ->> 'reason' = 'ended'
                 and public.leave_challenge((select v from ids where k = 'water')) ->> 'reason' = 'ended', 'no ticking or leaving once ended');
reset role;
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(public.leave_challenge((select v from ids where k = 'move')) ->> 'reason' = 'ended'
                 and (select count(*) from public.challenge_leaderboard((select v from ids where k = 'move'))) = 2,
  'an ended challenge keeps its leaderboard');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
update public.challenges set ends_on = public.org_today() + 3 where id = (select v from ids where k = 'move');
update public.challenges set audience = 'draft' where id = (select v from ids where k = 'move');
reset role;
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.challenges where id = (select v from ids where k = 'move'))
                 and not exists (select 1 from public.challenge_leaderboard((select v from ids where k = 'move'))),
  'back to draft hides it from its participants too');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
delete from public.challenges where id = (select v from ids where k = 'later');
select pg_temp.check(not exists (select 1 from public.challenge_participants where challenge_id = (select v from ids where k = 'later')),
  'deleting a challenge removes its participants');
reset role;

\echo 'ALL CHALLENGE CHECKS PASSED'
