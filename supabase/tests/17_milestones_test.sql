-- Avatars and milestones: RPC-only writes, exact thresholds, each milestone once, body goals never count, and the team
-- sees only the clients they coach. Uses alpha's coaches and clients from 16 .

create temp table who as select n, pg_temp.uid('c' || n || '@a.test') as u, pg_temp.org('alpha') as org from generate_series(1, 3) n;
grant select on who to authenticated;
delete from public.milestones where org_id is not null;
delete from public.client_avatars where org_id is not null;
delete from public.workout_sessions where user_id in (select u from who);
delete from public.activities where user_id in (select u from who);
delete from public.check_ins where user_id in (select u from who);
delete from public.goals where user_id in (select u from who);

-- 16 ends with coach B gone and other assignments: set what this file needs.
insert into public.org_members (org_id, user_id, role) values (pg_temp.org('alpha'), pg_temp.uid('stb@a.test'), 'staff')
on conflict (org_id, user_id) do update set role = 'staff', deactivated_at = null;
update public.profiles set active_org_id = pg_temp.org('alpha') where id = pg_temp.uid('stb@a.test');
delete from public.client_coaches where client_id in (select u from who);
insert into public.client_coaches (org_id, client_id, coach_id)
select org, u, pg_temp.uid(case n when 1 then 'sta@a.test' else 'stb@a.test' end) from who where n < 3;

create function pg_temp.look(p_hair text) returns jsonb language sql as $$
  select jsonb_build_object('skin', 'cocoa', 'hair', p_hair, 'hair_color', 'black', 'lips', 'natural', 'top', 'tank', 'top_color', 'gold',
                            'jewels', 'hoops', 'beard', 'none', 'backdrop', 'night') $$;

create function pg_temp.claim() returns text language sql as $$
  select coalesce(string_agg(x, ',' order by x), '') from jsonb_array_elements_text(public.claim_milestones() -> 'new') x $$;

-- ───────────────────────── Avatars ─────────────────────────
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check((public.set_avatar(pg_temp.look('curls')) ->> 'ok')::boolean and (public.set_avatar(pg_temp.look('braids')) ->> 'ok')::boolean, 'a client makes an avatar and changes it');
select pg_temp.check((select array_agg(look ->> 'hair') = '{braids}' from public.client_avatars), 'one row, the latest pick');
select pg_temp.check(public.set_avatar(null) ->> 'reason' = 'invalid' and public.set_avatar('[]') ->> 'reason' = 'invalid'
                 and public.set_avatar(pg_temp.look('bob') - 'top') ->> 'reason' = 'invalid'
                 and public.set_avatar(pg_temp.look('bob') || '{"note": "hi"}') ->> 'reason' = 'invalid'
                 and public.set_avatar(pg_temp.look('<b>')) ->> 'reason' = 'invalid'
                 and public.set_avatar(pg_temp.look('bob') || '{"top": {"a": 1}}') ->> 'reason' = 'invalid',
  'a missing, extra, nested or free-text part is refused');
select pg_temp.expect_error($$update public.client_avatars set look = '{}' where user_id = auth.uid()$$, 'no direct avatar write');
select pg_temp.expect_error($$insert into public.milestones (org_id, user_id, kind) values (public.current_org(), auth.uid(), 'lift_25000')$$,
  'a client can''t award themselves a milestone');
select pg_temp.check(pg_temp.claim() = '', 'nothing done, nothing earned');
reset role;

-- ───────────────────────── Thresholds ─────────────────────────
insert into public.activities (org_id, user_id, type, source, started_at, duration_s, distance_m)
select org, u, t, 'manual', now() - interval '2 hours', 3600, d from who, (values ('run', 1608), ('ride', 20000), ('walk', 9000)) v (t, d) where n = 1;
insert into public.goals (org_id, user_id, title, metric, target_value, status)
select org, u, 'Lighter', m, 60, 'achieved' from who, unnest(array['weight', 'body_fat', 'waist']) m where n = 1;
insert into public.goals (org_id, user_id, title, metric, target_value) select org, u, 'Pull-up', 'custom', 1 from who where n = 1;
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(pg_temp.claim() = '', '1,608 m, a ride, a long walk, body goals and an open goal earn nothing');
reset role;
insert into public.activities (org_id, user_id, type, source, started_at, duration_s, distance_m)
select org, u, t, 'manual', now() - interval '3 hours', 3600, d from who, (values ('run', 1609), ('swim', null)) v (t, d) where n = 1;
update public.goals set status = 'achieved' where metric = 'custom' and user_id = (select u from who where n = 1);
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(pg_temp.claim() = 'goal_1,run_mile,swim_1', 'a mile, a swim and a custom goal do');
select pg_temp.check(pg_temp.claim() = '', 'each milestone is announced once');
reset role;
-- On foot so far: 1,608 + 9,000 + 1,609. With these, 42,194 m: one short of a marathon.
insert into public.activities (org_id, user_id, type, source, started_at, duration_s, distance_m)
select org, u, t, 'manual', now() - interval '9 hours', 20000, d from who, (values ('run', 5000), ('hike', 24977)) v (t, d) where n = 1;
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(pg_temp.claim() = 'run_5k', '5 km in one run counts; 42,194 m on foot in total is not a marathon yet');
reset role;
insert into public.activities (org_id, user_id, type, source, started_at, duration_s, distance_m)
select org, u, 'walk', 'manual', now() - interval '1 hour', 60, 1 from who where n = 1;
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(pg_temp.claim() = 'foot_marathon', 'one metre more is');
reset role;

-- Workouts and weight: 9 finished + 1 open is not 10; sets count only once ticked.
insert into public.workout_sessions (org_id, user_id, workout_name, completed_at)
select org, u, 'W' || g, case when g < 10 then now() end from who, generate_series(1, 10) g where n = 1;
insert into public.exercises (org_id, name) select org, 'Milestone squat' from who where n = 1;
insert into public.set_logs (org_id, session_id, exercise_id, set_no, reps, load_kg, done)
select s.org_id, s.id, e.id, v.no, 10, v.kg, v.done
  from public.workout_sessions s join who on who.u = s.user_id and n = 1
  join public.exercises e on e.org_id = s.org_id and e.name = 'Milestone squat',
       (values (1, 99.9, true), (2, 500.0, false)) v (no, kg, done)
 where s.workout_name = 'W1';
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(pg_temp.claim() = 'workouts_1', '9 finished workouts and 999 kg: only the first workout counts');
reset role;
update public.workout_sessions set completed_at = now() where workout_name = 'W10' and user_id = (select u from who where n = 1);
update public.set_logs set load_kg = 100 where set_no = 1 and exercise_id = (select id from public.exercises where name = 'Milestone squat');
insert into public.check_ins (org_id, user_id, week_start, energy, sleep, stress, mood, nutrition, workouts)
select org, u, date_trunc('week', now())::date - 7 * w, 3, 3, 3, 3, 3, 'all' from who, generate_series(0, 3) w where n = 1;
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(pg_temp.claim() = 'check_ins_4,lift_1000,workouts_10', '10 workouts, 1,000 kg and 4 check-ins');
reset role;
delete from public.activities where user_id = (select u from who where n = 1);
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(pg_temp.claim() = '' and (select count(*) from public.milestones) = 9, 'a milestone is kept when its run is deleted');
reset role;

-- ───────────────────────── Who sees what ─────────────────────────
select pg_temp.act_as('c2@a.test');
set role authenticated;
select public.set_avatar(pg_temp.look('bob'));
select pg_temp.check((select array_agg(look ->> 'hair') = '{bob}' from public.client_avatars)
                 and not exists (select 1 from public.milestones), 'a client sees neither another client''s avatar nor their milestones');
reset role;
select pg_temp.act_as('sta@a.test');
set role authenticated;
select pg_temp.check((select array_agg(look ->> 'hair') = '{braids}' from public.client_avatars) and (select count(*) from public.milestones) = 9,
  'a coach sees those of their own client');
select pg_temp.check(public.set_avatar(pg_temp.look('braids')) ->> 'reason' = 'not_client' and public.claim_milestones() ->> 'reason' = 'not_client',
  'the team has no avatar and no milestones');
reset role;
select pg_temp.act_as('stb@a.test');
set role authenticated;
select pg_temp.check((select array_agg(look ->> 'hair') = '{bob}' from public.client_avatars) and not exists (select 1 from public.milestones),
  'and not those of another coach''s client');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_avatars) = 2 and (select count(*) from public.milestones) = 9, 'the owner sees all');
select pg_temp.expect_error($$delete from public.milestones where kind = 'run_mile'$$, 'and can''t take one away');
reset role;

\echo 'ALL MILESTONE CHECKS PASSED'
