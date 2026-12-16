-- Freemium: the paywall switch (owner only, off = nothing gated), premium vs free content in programs, guidance,
-- library and classes, gated coaching RPCs, comps (owner only, per feature or premium, expiry), what stays free.
-- Fixture: alpha has owner@a / staff@a / cust@a / free@a (Fran Free, a client since 10); 03 seeded alpha's guidance.

create temp table ids (k text primary key, v uuid);
grant select, insert, update on ids to authenticated;
insert into ids values ('free', pg_temp.uid('free@a.test')), ('staff', pg_temp.uid('staff@a.test'));

-- Premium content in alpha (the default), plus a free resource and a free class.
select pg_temp.act_as('owner@a.test');
set role authenticated;
insert into public.programs (name) values ('Paid plan');
insert into ids select 'program', id from public.programs where name = 'Paid plan';
insert into public.workouts (program_id, name) values ((select v from ids where k = 'program'), 'Day 1');
insert into ids select 'workout', id from public.workouts where name = 'Day 1' and program_id = (select v from ids where k = 'program');
insert into public.workout_exercises (workout_id, exercise_id, sets, reps)
values ((select v from ids where k = 'workout'), (select id from public.exercises order by name limit 1), 3, 10);
insert into ids select 'entry', id from public.workout_exercises where workout_id = (select v from ids where k = 'workout');
insert into public.resources (title, kind, url, audience) values ('Paid guide', 'link', 'https://example.com/paid', 'all');
insert into public.resources (title, kind, url, audience, access) values ('Free guide', 'link', 'https://example.com/free', 'all', 'free');
insert into public.classes (title, starts_at, duration_min, location, capacity) values ('Paid class', now() + interval '2 days', 45, 'Studio', 10);
insert into public.classes (title, starts_at, duration_min, location, capacity, access) values ('Free class', now() + interval '2 days', 45, 'Studio', 10, 'free');
insert into ids select 'paid_class', id from public.classes where title = 'Paid class';
insert into ids select 'free_class', id from public.classes where title = 'Free class';
select pg_temp.check((select access = 'premium' from public.programs where name = 'Paid plan')
                 and (select access = 'premium' from public.resources where title = 'Paid guide'),
  'content is premium unless marked free');
select pg_temp.check((public.assign_program((select v from ids where k = 'free'), (select v from ids where k = 'program')) ->> 'ok')::boolean,
  'the coach assigns the premium plan to Fran');
reset role;

-- ───────────────────────── Paywall off: nothing gated ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(public.my_access() = '{"paywall": false, "programs": true, "guidance": true, "library": true, "classes": true, "coaching": true}'::jsonb,
  'paywall off: a client has every feature');
select pg_temp.check(exists (select 1 from public.programs where name = 'Paid plan')
                 and exists (select 1 from public.resources where title = 'Paid guide')
                 and exists (select 1 from public.cycle_guidance)
                 and not exists (select 1 from public.locked_content()),
  'paywall off: premium content is readable and nothing is locked');
select pg_temp.check(public.set_paywall(true) ->> 'reason' = 'owner_only', 'a client can''t turn the paywall on');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check(public.set_paywall(true) ->> 'reason' = 'owner_only', 'nor can a coach');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.set_paywall(true) ->> 'ok')::boolean, 'the owner turns the paywall on');
reset role;
select pg_temp.check((select paywall from public.organizations where slug = 'alpha')
                 and not (select paywall from public.organizations where slug = 'beta'), 'only for her business');

-- ───────────────────────── Paywall on, no entitlement ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(public.my_access() = '{"paywall": true, "programs": false, "guidance": false, "library": false, "classes": false, "coaching": false}'::jsonb,
  'paywall on: a client without entitlements has no paid feature');
select pg_temp.check(not exists (select 1 from public.programs where name = 'Paid plan')
                 and not exists (select 1 from public.workouts where id = (select v from ids where k = 'workout'))
                 and not exists (select 1 from public.workout_exercises where id = (select v from ids where k = 'entry')),
  'the premium plan, its workouts and entries are hidden');
select pg_temp.check(public.start_workout((select v from ids where k = 'workout')) ->> 'reason' = 'premium_required',
  'start_workout refuses premium_required');
select pg_temp.check(not exists (select 1 from public.cycle_guidance), 'premium guidance is hidden');
select pg_temp.check(not exists (select 1 from public.resources where title = 'Paid guide')
                 and exists (select 1 from public.resources where title = 'Free guide'),
  'a premium resource is hidden, a free one is not');
select pg_temp.check(exists (select 1 from public.locked_content() where kind = 'program' and title = 'Paid plan')
                 and exists (select 1 from public.locked_content() where kind = 'resource' and title = 'Paid guide')
                 and not exists (select 1 from public.locked_content() where title = 'Free guide')
                 and (select count(*) from public.locked_content() where kind = 'guidance') > 0,
  'locked_content lists the premium plan, resource and guidance (titles only), not the free ones');
select pg_temp.check((select count(*) from public.classes where title in ('Paid class', 'Free class')) = 2,
  'the class schedule stays free');
select pg_temp.check(public.book_class((select v from ids where k = 'paid_class')) ->> 'reason' = 'premium_required',
  'booking a premium class refuses premium_required');
select pg_temp.check((public.book_class((select v from ids where k = 'free_class')) ->> 'ok')::boolean, 'a free class books');
select pg_temp.check(public.submit_check_in(3, 3, 3, 3, 3, 'all', null) ->> 'reason' = 'premium_required'
                 and public.send_message(null, 'Hi') ->> 'reason' = 'premium_required',
  'check-ins and messages need coaching');
select pg_temp.check((public.log_body_metrics(public.org_today(), 61, null, null, null, null, null, null) ->> 'ok')::boolean
                 and (public.save_cycle_settings('regular', null, true) ->> 'ok')::boolean
                 and (public.log_cycle_day(public.org_today(), 'light', null, null, null, null) ->> 'ok')::boolean,
  'body metrics and the cycle log stay free');
select pg_temp.expect_error($$insert into public.client_entitlements (user_id, feature, source) values (auth.uid(), 'premium', 'comp')$$,
  'a client can''t grant herself an entitlement');
select pg_temp.check(public.comp_client(auth.uid(), 'premium', null) ->> 'reason' = 'owner_only', 'nor comp herself');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check(public.my_access() = '{"paywall": true, "programs": true, "guidance": true, "library": true, "classes": true, "coaching": true}'::jsonb
                 and exists (select 1 from public.programs where name = 'Paid plan') and exists (select 1 from public.cycle_guidance),
  'the team is always entitled');
select pg_temp.check((public.send_message((select v from ids where k = 'free'), 'Hello Fran') ->> 'ok')::boolean,
  'the coach can still message a free client');
select pg_temp.check(public.comp_client((select v from ids where k = 'free'), 'premium', 30) ->> 'reason' = 'owner_only',
  'a coach can''t comp');
reset role;

-- ───────────────────────── Comps ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check(public.comp_client((select v from ids where k = 'free'), 'everything', 30) ->> 'reason' = 'invalid'
                 and public.comp_client((select v from ids where k = 'free'), 'premium', 0) ->> 'reason' = 'invalid'
                 and public.comp_client((select v from ids where k = 'free'), null, 30) ->> 'reason' = 'invalid',
  'unknown features and bad lengths are refused');
select pg_temp.check(public.comp_client((select v from ids where k = 'staff'), 'premium', 30) ->> 'reason' = 'not_found'
                 and public.comp_client(gen_random_uuid(), 'premium', 30) ->> 'reason' = 'not_found',
  'only a client of the business can be comped');
select pg_temp.check((public.comp_client((select v from ids where k = 'free'), 'programs', 30) ->> 'ok')::boolean,
  'the owner comps Fran programs for 30 days');
reset role;
select pg_temp.check((select expires_at between now() + interval '29 days' and now() + interval '31 days' and source = 'comp'
                        from public.client_entitlements where user_id = (select v from ids where k = 'free') and feature = 'programs'),
  'the server stamps the end, 30 days out');

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.my_access() ->> 'programs')::boolean and not (public.my_access() ->> 'guidance')::boolean,
  'a programs comp unlocks programs only');
select pg_temp.check(exists (select 1 from public.workout_exercises where id = (select v from ids where k = 'entry'))
                 and not exists (select 1 from public.locked_content() where kind = 'program'),
  'the plan is readable and no longer locked');
insert into ids select 'session', (public.start_workout((select v from ids where k = 'workout')) ->> 'session_id')::uuid;
select pg_temp.check((public.log_set((select v from ids where k = 'session'), (select v from ids where k = 'entry'), 1, 10, 20, null, true) ->> 'ok')::boolean,
  'she starts the workout and logs a set');
select pg_temp.check((select count(*) from public.client_entitlements) = 1, 'she reads her own entitlement');
reset role;

-- Expiry: the comp ran out mid-workout.
update public.client_entitlements set expires_at = now() - interval '1 second'
 where user_id = (select v from ids where k = 'free') and feature = 'programs';
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(not (public.my_access() ->> 'programs')::boolean
                 and public.log_set((select v from ids where k = 'session'), (select v from ids where k = 'entry'), 2, 10, 20, null, true) ->> 'reason' = 'premium_required',
  'an expired comp locks programs again, also for an open session');
select pg_temp.check((select count(*) from public.set_logs where session_id = (select v from ids where k = 'session')) = 1
                 and exists (select 1 from public.workout_sessions where id = (select v from ids where k = 'session')),
  'her history stays readable');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.comp_client((select v from ids where k = 'free'), 'premium', null) ->> 'ok')::boolean,
  'the owner comps Fran premium with no end');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(public.my_access() = '{"paywall": true, "programs": true, "guidance": true, "library": true, "classes": true, "coaching": true}'::jsonb
                 and not exists (select 1 from public.locked_content()),
  'premium unlocks every feature');
select pg_temp.check(exists (select 1 from public.cycle_guidance) and exists (select 1 from public.resources where title = 'Paid guide')
                 and (public.book_class((select v from ids where k = 'paid_class')) ->> 'ok')::boolean
                 and (public.send_message(null, 'Thanks!') ->> 'ok')::boolean,
  'she reads guidance and the paid guide, books the premium class and messages the coach');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.client_entitlements) and not (public.my_access() ->> 'library')::boolean,
  'another client sees none of Fran''s entitlements and stays locked');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_entitlements where user_id = (select v from ids where k = 'free')) = 2,
  'the team reads every client''s entitlements');
select pg_temp.check((public.end_comp((select v from ids where k = 'free'), 'premium') ->> 'ok')::boolean, 'the owner ends the comp');
select pg_temp.check(public.end_comp((select v from ids where k = 'free'), 'premium') ->> 'reason' = 'not_found', 'ending it again: not_found');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(not (public.my_access() ->> 'guidance')::boolean
                 and exists (select 1 from public.class_bookings where class_id = (select v from ids where k = 'paid_class')),
  'ended: locked again, and the booking she made stays');
select pg_temp.check((public.cancel_booking((select v from ids where k = 'paid_class')) ->> 'ok')::boolean,
  'cancelling a booking stays free');
reset role;

-- Free content: the owner marks one guidance block free.
select pg_temp.act_as('owner@a.test');
set role authenticated;
update public.cycle_guidance set access = 'free' where phase = 'menstrual' and topic = 'nutrition';
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_guidance) = 1, 'a free guidance block is readable');
reset role;

-- Paywall off again: everything opens.
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.set_paywall(false) ->> 'ok')::boolean, 'the owner turns the paywall off');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.my_access() ->> 'coaching')::boolean and (select count(*) from public.cycle_guidance) > 1,
  'paywall off: everything opens again');
reset role;

\echo 'ALL FREEMIUM CHECKS PASSED'
