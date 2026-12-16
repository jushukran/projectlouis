-- Coach assignment (20261224000000): in business alpha, coach A (sta@a.test) has client c1, coach B (stb@a.test) has
-- client c2, and c3 is unassigned. Every client-data table gets one row per client; each coach must see exactly their
-- own client's row, the owner all three. Write paths and Insights are mirrored A↔B with concrete numbers.

alter table public.org_members disable trigger test_assign_to_staff;

select pg_temp.new_user('sta@a.test', 'Ada Alpha');
select pg_temp.new_user('stb@a.test', 'Bea Beta');
select pg_temp.new_user('c1@a.test', 'Cora One');
select pg_temp.new_user('c2@a.test', 'Cleo Two');
select pg_temp.new_user('c3@a.test', 'Cass Three');
insert into public.org_members (org_id, user_id, role)
select pg_temp.org('alpha'), pg_temp.uid(e), r::public.member_role
  from (values ('sta@a.test', 'staff'), ('stb@a.test', 'staff'), ('c1@a.test', 'customer'),
               ('c2@a.test', 'customer'), ('c3@a.test', 'customer')) v (e, r);
update public.profiles set active_org_id = pg_temp.org('alpha')
 where id in (pg_temp.uid('sta@a.test'), pg_temp.uid('stb@a.test'), pg_temp.uid('c1@a.test'),
              pg_temp.uid('c2@a.test'), pg_temp.uid('c3@a.test'));
-- c3 joined a month ago; their latest activity (seeded below) is 20 days old: at risk.
update public.org_members set created_at = now() - interval '30 days'
 where org_id = pg_temp.org('alpha') and user_id = pg_temp.uid('c3@a.test');

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check(public.assign_coach(pg_temp.uid('c1@a.test'), pg_temp.uid('sta@a.test')) ->> 'ok' = 'true'
                 and public.assign_coach(pg_temp.uid('c2@a.test'), pg_temp.uid('stb@a.test')) ->> 'ok' = 'true',
  'the owner assigns c1 to coach A and c2 to coach B');
select pg_temp.check(public.assign_coach(pg_temp.uid('c1@a.test'), pg_temp.uid('c2@a.test')) ->> 'reason' = 'not_coach'
                 and public.assign_coach(pg_temp.uid('sta@a.test'), pg_temp.uid('stb@a.test')) ->> 'reason' = 'not_client'
                 and public.assign_coach(pg_temp.uid('cust@b.test'), pg_temp.uid('sta@a.test')) ->> 'reason' = 'not_client'
                 and public.assign_coach(pg_temp.uid('c1@a.test'), pg_temp.uid('staff@b.test')) ->> 'reason' = 'not_coach',
  'a client can''t coach, a coach isn''t a client, and another business''s people are refused');
reset role;

-- ───────────────────────── Seed: one row per client per table ─────────────────────────

create temp table ids as
select pg_temp.org('alpha') as org,
       (select coalesce(timezone, 'UTC') from public.organizations where id = pg_temp.org('alpha')) as tz;
alter table ids add column week date, add column program uuid, add column workout uuid, add column exercise uuid,
  add column class uuid, add column challenge uuid, add column resource uuid;
update ids set week = (now() at time zone tz)::date - (extract(isodow from (now() at time zone tz))::integer - 1);
grant select on ids to authenticated;

insert into public.exercises (org_id, name) values ((select org from ids), 'Assign squat');
insert into public.programs (org_id, name) values ((select org from ids), 'Assign plan');
update ids set exercise = (select id from public.exercises where name = 'Assign squat' and org_id = ids.org),
               program = (select id from public.programs where name = 'Assign plan' and org_id = ids.org);
insert into public.workouts (org_id, program_id, name, position)
select org, program, 'Day ' || n, n from ids, generate_series(1, 3) n;   -- 3 workouts a week
update ids set workout = (select id from public.workouts where program_id = ids.program and position = 1);
insert into public.classes (org_id, title, starts_at, duration_min, capacity, location)
select org, 'Assign class', now() - interval '1 hour', 45, 4, 'Studio' from ids;
insert into public.challenges (org_id, title, metric, starts_on, ends_on, audience)
select org, 'Assign challenge', 'habit', week - 7, week + 13, 'selected' from ids;
insert into public.resources (org_id, title, kind, url, audience)
select org, 'Assign link', 'link', 'https://example.com/x', 'selected' from ids;
update ids set class = (select id from public.classes where title = 'Assign class' and org_id = ids.org),
               challenge = (select id from public.challenges where title = 'Assign challenge' and org_id = ids.org),
               resource = (select id from public.resources where title = 'Assign link' and org_id = ids.org);

create temp table cl as
select n, pg_temp.uid('c' || n || '@a.test') as u from generate_series(1, 3) n;
grant select on cl to authenticated;

insert into public.client_profiles (org_id, user_id, submitted_at)
select org, u, case when n = 1 then now() end from ids, cl;                 -- only c1 onboarded
insert into public.program_assignments (org_id, program_id, user_id) select org, program, u from ids, cl;
-- Completed this week: c1 2, c2 1, c3 0 (c3 gets an open session so every client has a row).
insert into public.workout_sessions (org_id, user_id, workout_id, workout_name, completed_at)
select org, u, workout, 'Day 1', case when n < 3 then now() end from ids, cl;
insert into public.workout_sessions (org_id, user_id, workout_id, workout_name, completed_at)
select org, u, workout, 'Day 2', now() from ids, cl where n = 1;
insert into public.set_logs (org_id, session_id, exercise_id, set_no)
select ids.org, s.id, ids.exercise, 1 from ids join public.workout_sessions s on s.org_id = ids.org and s.workout_name = 'Day 1'
  join cl on cl.u = s.user_id;
insert into public.cycle_settings (org_id, user_id) select org, u from ids, cl;
insert into public.cycle_days (org_id, user_id, day, flow, updated_at)
select org, u, week - 20, 'light', now() - interval '20 days' from ids, cl;
insert into public.goals (org_id, user_id, title, metric, target_value) select org, u, 'Goal ' || n, 'custom', 10 from ids, cl;
insert into public.body_metrics (org_id, user_id, measured_on, weight_kg) select org, u, week - 20, 70 from ids, cl;
update public.body_metrics set updated_at = now() - interval '20 days'
 where org_id = (select org from ids) and user_id in (select u from cl);
insert into public.progress_photos (id, org_id, user_id, taken_on, pose, file_path)
select g, org, u, week - 20, 'front', org || '/' || u || '/' || g || '.jpg' from ids, cl, lateral (select gen_random_uuid() g where cl.u is not null) x;
-- Check-ins: c1 this week and last week (streak 2), c2 three weeks ago only (streak 0), c3 none… but a row each:
-- c3's is from 10 weeks ago, submitted then.
insert into public.check_ins (org_id, user_id, week_start, energy, sleep, stress, mood, nutrition, workouts, submitted_at)
select org, u, week - w, 3, 3, 3, 3, 3, 'all', now() - make_interval(days => w)
  from ids, cl, lateral (select unnest(case n when 1 then array[0, 7] when 2 then array[21] else array[70] end) w) x;
insert into public.messages (org_id, client_id, sender_id, body) select org, u, u, 'Hi ' || n from ids, cl;
insert into public.class_bookings (org_id, class_id, user_id) select org, class, u from ids, cl;
insert into public.challenge_participants (org_id, challenge_id, user_id) select org, challenge, u from ids, cl;
insert into public.challenge_shares (org_id, challenge_id, user_id) select org, challenge, u from ids, cl;
insert into public.challenge_ticks (org_id, challenge_id, user_id, day) select org, challenge, u, week - 7 from ids, cl;
update public.challenge_ticks set created_at = now() - interval '20 days'
 where org_id = (select org from ids) and user_id in (select u from cl);
insert into public.leaderboard_privacy (org_id, user_id, hide_name) select org, u, false from ids, cl;
insert into public.resource_shares (org_id, resource_id, user_id) select org, resource, u from ids, cl;
-- c1 premium (no end), c2's comp expired, c3 premium.
insert into public.client_entitlements (org_id, user_id, feature, source, expires_at)
select org, u, 'premium', 'comp', case when n = 2 then now() - interval '1 day' end from ids, cl;
insert into public.activities (org_id, user_id, type, source, started_at, duration_s)
select org, u, 'run', 'manual', now() - interval '40 days', 600 from ids, cl;
insert into public.activity_settings (org_id, user_id, share_routes) select org, u, true from ids, cl;
insert into public.health_days (org_id, user_id, source, day, steps) select org, u, 'apple_health', week - 40, 5000 from ids, cl;

-- ───────────────────────── Reads ─────────────────────────

-- For the caller: per client-data table, which of c1..c3 own the rows they can see.
create function pg_temp.seen() returns table (tbl text, clients text) language plpgsql as $$
declare
  t text;
  c text;
begin
  for t, c in select * from (values ('client_profiles', 'user_id'), ('program_assignments', 'user_id'),
                ('workout_sessions', 'user_id'), ('cycle_settings', 'user_id'), ('cycle_days', 'user_id'),
                ('goals', 'user_id'), ('body_metrics', 'user_id'), ('progress_photos', 'user_id'),
                ('check_ins', 'user_id'), ('messages', 'client_id'), ('class_bookings', 'user_id'),
                ('challenge_participants', 'user_id'), ('challenge_shares', 'user_id'), ('challenge_ticks', 'user_id'),
                ('leaderboard_privacy', 'user_id'), ('resource_shares', 'user_id'), ('client_entitlements', 'user_id'),
                ('activities', 'user_id'), ('activity_settings', 'user_id'), ('health_days', 'user_id'),
                ('org_members', 'user_id'), ('profiles', 'id'), ('org_people', 'id')) v
  loop
    tbl := t;
    execute format('select coalesce(string_agg(distinct cl.n::text, '','' order by cl.n::text), '''')
                      from public.%I x join cl on cl.u = x.%I', t, c) into clients;
    return next;
  end loop;
  tbl := 'set_logs';
  select coalesce(string_agg(distinct cl.n::text, ',' order by cl.n::text), '') into clients
    from public.set_logs l join public.workout_sessions s on s.id = l.session_id join cl on cl.u = s.user_id;
  return next;
end $$;
grant execute on function pg_temp.seen() to authenticated;

create function pg_temp.expect_seen(p_who text, p_want text) returns void language plpgsql as $$
declare
  r record;
  bad text := '';
begin
  for r in select * from pg_temp.seen() loop
    if r.clients is distinct from p_want then bad := bad || r.tbl || '=' || r.clients || ' '; end if;
  end loop;
  if bad <> '' then raise exception 'FAIL: % should see clients {%} everywhere; saw %', p_who, p_want, bad; end if;
  raise notice 'ok   % sees exactly clients {%} in 24 client-data and identity tables', p_who, p_want;
end $$;
grant execute on function pg_temp.expect_seen(text, text) to authenticated;

select pg_temp.act_as('sta@a.test');
set role authenticated;
select pg_temp.expect_seen('coach A', '1');
select pg_temp.check((select count(*) from public.client_coaches c join cl on cl.u = c.client_id) = 1,
  'coach A sees only their own assignment');
select pg_temp.check((select count(*) from public.client_flags() f join cl on cl.u = f.user_id) = 1
                 and exists (select 1 from public.client_flags() where user_id = pg_temp.uid('c1@a.test')),
  'coach A''s flags list only c1');
reset role;
select pg_temp.act_as('stb@a.test');
set role authenticated;
select pg_temp.expect_seen('coach B', '2');
select pg_temp.check((select count(*) from public.client_flags() f join cl on cl.u = f.user_id) = 1
                 and exists (select 1 from public.client_flags() where user_id = pg_temp.uid('c2@a.test')),
  'coach B''s flags list only c2');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.expect_seen('the owner', '1,2,3');
select pg_temp.check((select count(*) from public.client_coaches c join cl on cl.u = c.client_id) = 2,
  'the owner sees both assignments (c3 has none)');
reset role;
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_coaches) = 1
                 and (select coach_id from public.client_coaches) = pg_temp.uid('sta@a.test'),
  'a client sees their own coach assignment only');
reset role;

-- Shared business content stays visible to every coach.
select pg_temp.act_as('stb@a.test');
set role authenticated;
select pg_temp.check(exists (select 1 from public.programs where id = (select program from ids))
                 and exists (select 1 from public.classes where id = (select class from ids))
                 and exists (select 1 from public.challenges where id = (select challenge from ids))
                 and exists (select 1 from public.resources where id = (select resource from ids))
                 and exists (select 1 from public.exercises where id = (select exercise from ids)),
  'coach B still sees programs, exercises, classes, challenges and resources');
select pg_temp.check((select public.booked_count(c) from public.classes c where c.id = (select class from ids)) = 3,
  'class counts stay business-wide (3 booked) for a coach with one of the three');
reset role;

-- ───────────────────────── Writes, mirrored A↔B ─────────────────────────

create function pg_temp.writes(p_me text, p_mine int, p_theirs int) returns void language plpgsql as $$
declare
  v_mine   uuid := (select u from cl where n = p_mine);
  v_theirs uuid := (select u from cl where n = p_theirs);
  v_ci     uuid;
  v_n      int;
begin
  perform pg_temp.check(public.assign_coach(v_theirs, auth.uid()) ->> 'reason' = 'not_owner'
                    and public.assign_coach(v_mine, null) ->> 'reason' = 'not_owner',
    p_me || ' can''t assign or unassign clients, not even their own');
  perform pg_temp.expect_error(format($q$insert into public.client_coaches (org_id, client_id, coach_id)
                                         values (%L, %L, %L)$q$, (select org from ids), v_theirs, auth.uid()),
    p_me || ' can''t write client_coaches directly');
  perform pg_temp.check(public.assign_program(v_theirs, (select program from ids)) ->> 'reason' = 'not_client'
                    and public.assign_program(v_mine, (select program from ids)) ->> 'ok' = 'true',
    p_me || ': assign_program refused for the other coach''s client, allowed for their own');
  perform pg_temp.check(public.send_message(v_theirs, 'psst') ->> 'reason' = 'not_found'
                    and public.send_message(v_mine, 'hello') ->> 'ok' = 'true',
    p_me || ': send_message refused for the other coach''s client, allowed for their own');
  reset role;
  select id into v_ci from public.check_ins where user_id = v_theirs order by week_start desc limit 1;
  set local role authenticated;
  perform pg_temp.check(public.reply_check_in(v_ci, 'nice') ->> 'reason' = 'not_found',
    p_me || ': reply_check_in refused for the other coach''s client');
  perform pg_temp.expect_error(format($q$insert into public.goals (org_id, user_id, title, metric, target_value)
                                         values (%L, %L, 'x', 'custom', 1)$q$, (select org from ids), v_theirs),
    p_me || ' can''t add a goal for the other coach''s client');
  update public.goals set title = 'pwned' where user_id = v_theirs;
  get diagnostics v_n = row_count;
  perform pg_temp.check(v_n = 0, p_me || ' can''t edit the other coach''s client''s goal');
  delete from public.goals where user_id = v_theirs;
  get diagnostics v_n = row_count;
  perform pg_temp.check(v_n = 0, p_me || ' can''t delete it either');
  update public.goals set target_value = 12 where user_id = v_mine;
  get diagnostics v_n = row_count;
  perform pg_temp.check(v_n = 1, p_me || ' edits their own client''s goal');
  perform pg_temp.expect_error(format($q$insert into public.resource_shares (org_id, resource_id, user_id)
                                         values (%L, %L, %L)$q$, (select org from ids), (select resource from ids), v_theirs),
    p_me || ' can''t share a resource with the other coach''s client');
  delete from public.challenge_shares where user_id = v_theirs;
  get diagnostics v_n = row_count;
  perform pg_temp.check(v_n = 0, p_me || ' can''t unshare a challenge from the other coach''s client');
  perform pg_temp.check(
    exists (select 1 from public.challenge_leaderboard((select challenge from ids))
             where user_id is null and name = case p_theirs when 1 then 'Cora' else 'Cleo' end)
    and exists (select 1 from public.challenge_leaderboard((select challenge from ids))
                 where user_id = v_mine and name = case p_mine when 1 then 'Cora One' else 'Cleo Two' end)
    and not exists (select 1 from public.challenge_leaderboard((select challenge from ids)) where user_id = v_theirs),
    p_me || '''s leaderboard: own client by id and full name, the other''s by first name only');
end $$;
grant execute on function pg_temp.writes(text, int, int) to authenticated;

select pg_temp.act_as('sta@a.test');
set role authenticated;
select pg_temp.writes('coach A', 1, 2);
reset role;
select pg_temp.act_as('stb@a.test');
set role authenticated;
select pg_temp.writes('coach B', 2, 1);
reset role;
select pg_temp.check((select count(*) from public.goals where title = 'pwned') = 0
                 and (select count(*) from public.goals g join cl on cl.u = g.user_id where g.target_value = 12) = 2
                 and (select count(*) from public.messages m join cl on cl.u = m.client_id) = 5
                 and (select count(*) from public.check_ins k join cl on cl.u = k.user_id where k.coach_reply is not null) = 0
                 and (select count(*) from public.resource_shares s join cl on cl.u = s.user_id) = 3
                 and (select count(*) from public.challenge_shares s join cl on cl.u = s.user_id) = 3,
  'afterwards: no foreign goal edits, each coach messaged only their own client, nothing else changed');

-- ───────────────────────── Insights, mirrored ─────────────────────────

create temp table ins (who text, j jsonb);
grant insert, select on ins to authenticated;
select pg_temp.act_as('sta@a.test');
set role authenticated;
insert into ins select 'A', public.team_insights(7);
select pg_temp.check(public.team_insights(14) ->> 'reason' = 'invalid', 'insights: only 7/30/90 days');
reset role;
select pg_temp.act_as('stb@a.test');
set role authenticated;
insert into ins select 'B', public.team_insights(7);
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
insert into ins select 'O', public.team_insights(30);
reset role;
select pg_temp.act_as('c1@a.test');
set role authenticated;
select pg_temp.check(public.team_insights(7) ->> 'reason' = 'not_team', 'a client can''t read insights');
reset role;

select pg_temp.check(
  (select (j->'totals'->>'clients')::int = 1 and (j->'totals'->>'active')::int = 1 and (j->'totals'->>'onboarded')::int = 1
      and (j->'totals'->>'workouts_done')::int = 2 and (j->'totals'->>'workouts_planned')::int = 3
      and (j->'totals'->>'premium')::int = 1 and (j->'totals'->>'at_risk')::int = 0
      and (j->'totals'->>'in_challenge')::int = 1 and (j->'totals'->>'with_streak')::int = 1
      and (j->'clients'->0->>'user_id')::uuid = pg_temp.uid('c1@a.test') and (j->'clients'->0->>'streak')::int = 2
      and j->'coaches' = 'null'::jsonb
     from ins where who = 'A'),
  'coach A''s insights: c1 only, 2 of 3 workouts, onboarded, premium, streak 2, not at risk, no coach breakdown');
select pg_temp.check(
  (select (j->'totals'->>'clients')::int = 1 and (j->'totals'->>'active')::int = 1 and (j->'totals'->>'onboarded')::int = 0
      and (j->'totals'->>'workouts_done')::int = 1 and (j->'totals'->>'workouts_planned')::int = 3
      and (j->'totals'->>'premium')::int = 0 and (j->'totals'->>'at_risk')::int = 0
      and (j->'totals'->>'in_challenge')::int = 1 and (j->'totals'->>'with_streak')::int = 0
      and (j->'clients'->0->>'user_id')::uuid = pg_temp.uid('c2@a.test') and (j->'clients'->0->>'streak')::int = 0
      and j->'coaches' = 'null'::jsonb
     from ins where who = 'B'),
  'coach B''s insights (mirror): c2 only, 1 of 3 workouts, not onboarded, comp expired, streak 0');
select pg_temp.check(
  (select (j->'classes'->>'booked')::int >= 3 from ins where who = 'A')
  and (select j->'classes' from ins where who = 'A') = (select j->'classes' from ins where who = 'B'),
  'class fill is business-wide and the same for both coaches');
select pg_temp.check(
  (select bool_and(exists (select 1 from jsonb_array_elements(j->'clients') c where (c->>'user_id')::uuid = cl.u))
     from ins, cl where who = 'O')
  and (select (c->>'at_risk')::boolean and (c->>'last_active')::timestamptz < now() - interval '19 days'
         from ins, jsonb_array_elements(j->'clients') c where who = 'O' and (c->>'user_id')::uuid = pg_temp.uid('c3@a.test')),
  'the owner''s insights list all three; c3 (last active 20 days ago) is at risk');
select pg_temp.check(
  (select (c->>'clients')::int = 1 and (c->>'done')::int = 2 and (c->>'planned')::int = 3
     from ins, jsonb_array_elements(j->'coaches') c where who = 'O' and (c->>'coach_id')::uuid = pg_temp.uid('sta@a.test'))
  and (select (c->>'clients')::int = 1 and (c->>'done')::int = 1 and (c->>'planned')::int = 3
     from ins, jsonb_array_elements(j->'coaches') c where who = 'O' and (c->>'coach_id')::uuid = pg_temp.uid('stb@a.test'))
  and (select (c->>'clients')::int = 1 and (c->>'at_risk')::int = 1 and (c->>'done')::int = 0 and (c->>'planned')::int = 3
     from ins, jsonb_array_elements(j->'coaches') c where who = 'O' and c->>'coach_id' is null),
  'the owner''s per-coach breakdown: A 1 client 2/3, B 1 client 1/3, unassigned 1 client 0/3 at risk');

-- ───────────────────────── Reassign, unassign, coach leaves ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check(public.assign_coach(pg_temp.uid('c3@a.test'), pg_temp.uid('sta@a.test')) ->> 'ok' = 'true',
  'the owner assigns c3 to coach A');
reset role;
select pg_temp.act_as('sta@a.test');
set role authenticated;
select pg_temp.expect_seen('coach A after c3 is assigned', '1,3');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check(public.assign_coach(pg_temp.uid('c1@a.test'), pg_temp.uid('stb@a.test')) ->> 'ok' = 'true'
                 and public.assign_coach(pg_temp.uid('c3@a.test'), null) ->> 'ok' = 'true',
  'the owner moves c1 to coach B and unassigns c3');
reset role;
select pg_temp.act_as('sta@a.test');
set role authenticated;
select pg_temp.expect_seen('coach A after the move', '');
reset role;
select pg_temp.act_as('stb@a.test');
set role authenticated;
select pg_temp.expect_seen('coach B after the move', '1,2');
reset role;
delete from public.org_members where org_id = pg_temp.org('alpha') and user_id = pg_temp.uid('stb@a.test');
select pg_temp.check(not exists (select 1 from public.client_coaches where coach_id = pg_temp.uid('stb@a.test')),
  'a departing coach''s assignments go with their membership');

alter table public.org_members enable trigger test_assign_to_staff;

\echo 'ALL COACH ASSIGNMENT CHECKS PASSED'
