-- Programs: exercise library, builder writes, assignment, a client's reach, logging with server stamps.
-- Fixture from 03: each business has 'Plan a'/'Plan b' assigned to cust@x.test with an open logged session.

select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('cust3@a.test', 'customer');
reset role;
select pg_temp.new_user('cust3@a.test', 'Cy Client');

-- The fixture client's ids, read as postgres.
create temp table prog as
select 'alpha'::text as org, jsonb_build_object('workout', w.id, 'entry', e.id, 'session', s.id) as ids
  from public.programs p join public.workouts w on w.program_id = p.id
  join public.workout_exercises e on e.workout_id = w.id
  join public.workout_sessions s on s.workout_id = w.id
 where p.name = 'Plan a';
grant select on prog to authenticated;
select pg_temp.check((select count(*) from prog) = 1, 'fixture: alpha''s client has a program and an open session');

-- ───────────────────────── Library ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
select public.switch_org(pg_temp.org('alpha'));
select pg_temp.check(public.seed_exercises() ->> 'reason' = 'not_owner', 'staff can''t seed the starter library');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.seed_exercises() ->> 'added')::int >= 30, 'the owner seeds a starter library');
select pg_temp.check((public.seed_exercises() ->> 'added')::int = 0, 'seeding again adds nothing');
select pg_temp.expect_error($$insert into public.exercises (name) values ('  plank ')$$, 'names are unique per business, ignoring case');
select pg_temp.expect_error($$insert into public.exercises (name, muscles) values ('Flyer', '{wings}')$$, 'unknown muscle refused');
select pg_temp.expect_error($$insert into public.exercises (name, muscles) values ('Nested', '{{chest}}')$$, 'a nested list is refused');
select pg_temp.expect_error($$insert into public.exercises (name, video_url) values ('Vid', 'javascript:alert(1)')$$,
  'only https video links');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
insert into public.exercises (name, muscles, equipment, video_url) values ('Cable fly', '{chest}', '{cable}', 'https://example.com/fly');
insert into public.exercises (name, muscles) values ('Secret move', '{core}');
select pg_temp.check((select count(*) from public.exercises where name in ('Cable fly', 'Secret move')) = 2, 'staff add exercises');

-- ───────────────────────── Builder ─────────────────────────

insert into public.programs (name, weeks) values ('Strong start', 6);
insert into public.workouts (program_id, name, position)
select id, d, p from public.programs, (values ('Day A', 0), ('Day B', 1)) v(d, p) where name = 'Strong start';
insert into public.workout_exercises (workout_id, exercise_id, position, sets, reps, reps_max, effort, rest_seconds)
select w.id, e.id, 0, 3, 8, 12, 'hard', 90 from public.workouts w, public.exercises e where w.name = 'Day A' and e.name = 'Goblet squat';
insert into public.workout_exercises (workout_id, exercise_id, position, sets, seconds)
select w.id, e.id, 1, 2, 30 from public.workouts w, public.exercises e where w.name = 'Day A' and e.name = 'Plank';
select pg_temp.expect_error($$insert into public.workout_exercises (workout_id, exercise_id, reps, seconds)
  select w.id, e.id, 5, 30 from public.workouts w, public.exercises e where w.name = 'Day A' and e.name = 'Plank'$$,
  'an entry is reps or time, not both');
select pg_temp.expect_error($$insert into public.workout_exercises (workout_id, exercise_id, reps, reps_max)
  select w.id, e.id, 10, 8 from public.workouts w, public.exercises e where w.name = 'Day A' and e.name = 'Plank'$$,
  'a rep range must go up');
select pg_temp.expect_error($$insert into public.workout_exercises (workout_id, exercise_id, reps, rest_seconds)
  select w.id, e.id, 10, 17 from public.workouts w, public.exercises e where w.name = 'Day A' and e.name = 'Plank'$$,
  'rest is one of the offered values');
insert into public.programs (name, archived) values ('Old plan', true);
select pg_temp.check(public.assign_program(pg_temp.uid('cust3@a.test'), (select id from public.programs where name = 'Old plan')) ->> 'reason' = 'archived',
  'an archived program can''t be assigned');
select pg_temp.check(public.assign_program(pg_temp.uid('staff@a.test'), (select id from public.programs where name = 'Strong start')) ->> 'reason' = 'not_client',
  'only clients get programs');
select pg_temp.check(public.assign_program(pg_temp.uid('cust3@a.test'), gen_random_uuid()) ->> 'reason' = 'not_found', 'unknown program');
select pg_temp.check((public.assign_program(pg_temp.uid('cust3@a.test'), (select id from public.programs where name = 'Strong start')) ->> 'ok')::boolean,
  'staff assign a program to a client');
select pg_temp.check((public.assign_program(pg_temp.uid('cust3@a.test'), (select id from public.programs where name = 'Strong start')) ->> 'ok')::boolean,
  'assigning the same program again is fine');
select pg_temp.check((select count(*) from public.program_assignments where user_id = pg_temp.uid('cust3@a.test')) = 1,
  'assigning the same program again changes nothing');
select pg_temp.expect_error($$update public.program_assignments set ended_at = now() where true$$, 'the team can''t edit assignments directly');
reset role;

-- ───────────────────────── The client ─────────────────────────

select pg_temp.act_as('cust3@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.programs) = 1 and (select count(*) from public.workouts) = 2,
  'a client sees their program and its workouts only');
select pg_temp.check((select array_agg(name order by name) from public.exercises) = '{"Goblet squat",Plank}',
  'a client sees only the exercises their workouts use (not the library, not staff''s secret move)');
select pg_temp.check(public.seed_exercises() ->> 'reason' = 'not_owner', 'a client can''t seed');
select pg_temp.expect_error($$insert into public.exercises (name) values ('Mine')$$, 'a client can''t add exercises');
select pg_temp.check(not exists (select 1 from public.exercises e where e.name = 'Plank'
                                    and exists (select 1 from public.exercises x where x.id = e.id and x.archived)),
  'sanity: plank is visible and active');
update public.workout_exercises set sets = 9 where true;
select pg_temp.check((select max(sets) from public.workout_exercises) = 3, 'a client''s direct edit to their plan changes nothing');
select pg_temp.check(public.start_workout((select (ids->>'workout')::uuid from prog where org = 'alpha')) ->> 'reason' = 'not_assigned',
  'a client can''t start a workout from someone else''s program');

create temp table s as select (public.start_workout((select id from public.workouts where name = 'Day A')) ->> 'session_id')::uuid as id;
grant select on s to authenticated;
select pg_temp.check((public.start_workout((select id from public.workouts where name = 'Day A')) ->> 'session_id')::uuid = (select id from s),
  'starting an open workout again resumes it');
select pg_temp.check(public.finish_workout((select id from s)) ->> 'reason' = 'nothing_logged', 'an empty session can''t be finished');
select pg_temp.check((public.log_set((select id from s), (select id from public.workout_exercises where reps = 8), 1, 10, 16, null, true) ->> 'ok')::boolean,
  'a client logs a set');
select pg_temp.check((public.log_set((select id from s), (select id from public.workout_exercises where reps = 8), 1, 12, 16.5, null, true) ->> 'ok')::boolean,
  'logging the same set again succeeds');
select pg_temp.check((select count(*) from public.set_logs where session_id = (select id from s)) = 1
                 and (select reps = 12 and load_kg = 16.5 and logged_at <= now() from public.set_logs where session_id = (select id from s)),
  'logging the same set again replaces it (server-stamped)');
select pg_temp.check((public.log_set((select id from s), (select id from public.workout_exercises where seconds = 30), 1, null, null, 35, true) ->> 'ok')::boolean,
  'a timed set logs seconds');
select pg_temp.check(public.log_set((select id from s), (select id from public.workout_exercises where reps = 8), 2, -1, null, null, true) ->> 'field' = 'reps',
  'negative reps refused, naming the field');
select pg_temp.check(public.log_set((select id from s), (select id from public.workout_exercises where reps = 8), 21, 5, null, null, true) ->> 'field' = 'set_no',
  'set numbers stop at 20');
select pg_temp.check(public.log_set((select id from s), (select id from public.workout_exercises where reps = 8), 2, 5, 5000, null, true) ->> 'reason' = 'invalid',
  'an absurd load is refused');
select pg_temp.check(public.log_set((select id from s), (select (ids->>'entry')::uuid from prog where org = 'alpha'), 1, 5, null, null, true) ->> 'reason' = 'not_found',
  'an entry from another workout is refused');
select pg_temp.check(public.log_set((select (ids->>'session')::uuid from prog where org = 'alpha'), (select id from public.workout_exercises where reps = 8), 1, 5, null, null, true) ->> 'reason' = 'not_found',
  'another client''s session is refused');
select pg_temp.expect_error($$insert into public.set_logs (session_id, exercise_id, set_no) select id, (select id from public.exercises limit 1), 3 from s$$,
  'no direct log inserts');
select pg_temp.check((public.finish_workout((select id from s)) ->> 'ok')::boolean, 'a client finishes the workout');
select pg_temp.check((select completed_at is not null and completed_at >= started_at from public.workout_sessions where id = (select id from s)),
  'a client finishes the workout, stamped by the server');
select pg_temp.check(public.log_set((select id from s), (select id from public.workout_exercises where reps = 8), 2, 5, null, null, true) ->> 'reason' = 'finished',
  'a finished session takes no more sets');
select pg_temp.check(public.finish_workout((select id from s)) ->> 'reason' = 'finished', 'and can''t be finished twice');
select pg_temp.check((public.start_workout((select id from public.workouts where name = 'Day A')) ->> 'session_id')::uuid <> (select id from s),
  'starting the workout again opens a new session');
select pg_temp.check(public.assign_program(auth.uid(), null) ->> 'reason' = 'not_team', 'a client can''t change assignments');
reset role;

-- ───────────────────────── The coach reads; plans change, logs stay ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.set_logs l join public.workout_sessions w on w.id = l.session_id
                       where w.user_id = pg_temp.uid('cust3@a.test')) = 2, 'the coach reads the client''s logs');
select pg_temp.expect_error($$delete from public.exercises where name = 'Goblet squat'$$, 'an exercise in use can''t be deleted');
update public.exercises set archived = true where name = 'Goblet squat';
delete from public.workout_exercises where reps = 8;
delete from public.workouts where name = 'Day A';
select pg_temp.check((select count(*) from public.set_logs l join public.workout_sessions w on w.id = l.session_id
                       where w.user_id = pg_temp.uid('cust3@a.test') and l.workout_exercise_id is null) = 2
                 and (select count(*) from public.workout_sessions where user_id = pg_temp.uid('cust3@a.test')
                         and workout_id is null and workout_name = 'Day A') = 2,
  'deleting a workout keeps the logs (link cleared, workout name kept)');
select pg_temp.check((public.assign_program(pg_temp.uid('cust3@a.test'), (select id from public.programs where name = 'Plan a')) ->> 'ok')::boolean,
  'the coach switches the client to another program');
select pg_temp.check((select count(*) from public.program_assignments where user_id = pg_temp.uid('cust3@a.test') and ended_at is null) = 1
                 and (select ended_at is not null from public.program_assignments a join public.programs p on p.id = a.program_id
                       where a.user_id = pg_temp.uid('cust3@a.test') and p.name = 'Strong start'),
  'a new program ends the previous one');
reset role;

select pg_temp.act_as('cust3@a.test');
set role authenticated;
select pg_temp.check(public.start_workout((select id from public.workouts where name = 'Day B')) ->> 'reason' = 'not_assigned',
  'workouts of an ended program can''t be started');
select pg_temp.check((select count(*) from public.exercises where name = 'Goblet squat') = 1,
  'a client still sees exercises in their own logs');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.remove_member(pg_temp.uid('cust3@a.test'));
reset role;
select pg_temp.check(not exists (select 1 from public.workout_sessions where user_id = pg_temp.uid('cust3@a.test'))
                 and not exists (select 1 from public.program_assignments where user_id = pg_temp.uid('cust3@a.test')),
  'removing a client deletes their assignments and logs');

\echo 'ALL PROGRAM CHECKS PASSED'
