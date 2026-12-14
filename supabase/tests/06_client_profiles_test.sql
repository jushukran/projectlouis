-- Client intake (client_profiles + save_client_profile): who reads, who writes, field limits, onboarding state.

select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('cust2@a.test', 'customer');
reset role;
select pg_temp.new_user('cust2@a.test', 'Cleo Client');

create temp table parq as select '"parq_heart": false, "parq_chest_pain": false, "parq_dizziness": false, "parq_chronic": false, "parq_medication": false, "parq_bone_joint": false'::text as p;
grant select on parq to authenticated;

select pg_temp.act_as('cust2@a.test');
set role authenticated;
select pg_temp.check(not exists (select 1 from public.client_profiles), 'a new client has no answers yet');

-- Drafts: any subset, saved as a whole (a missing key clears it).
select pg_temp.check((public.save_client_profile('{"goals": ["mobility", "lose_fat", "mobility"], "goal_note": "  ", "health_notes": "  Old knee op  "}') ->> 'ok')::boolean,
  'a client saves a draft');
select pg_temp.check((select goals = '{lose_fat,mobility}' and goal_note is null and health_notes = 'Old knee op'
                             and submitted_at is null and units = 'metric' from public.client_profiles),
  'duplicates dropped, text trimmed, blanks become null, not yet submitted');

-- Refusals are values, not errors.
select pg_temp.check(public.save_client_profile('{"goals": ["get_rich"]}') ->> 'field' = 'goals', 'unknown goal refused');
select pg_temp.check(public.save_client_profile('{"weight_kg": 900}') ->> 'reason' = 'invalid', 'absurd weight refused');
select pg_temp.check(public.save_client_profile('{"weight_kg": 20}') ->> 'field' = 'weight_kg', 'too-low weight names its field');
select pg_temp.check(public.save_client_profile('{"days_per_week": "lots"}') ->> 'reason' = 'invalid', 'wrong type refused');
select pg_temp.check(public.save_client_profile(format('{"birth_year": %s}', extract(year from now())::int - 5)::jsonb) ->> 'field' = 'birth_year',
  'a child''s birth year refused');
select pg_temp.check(public.save_client_profile('{"submitted_at": "2020-01-01T00:00:00Z"}') ->> 'reason' = 'unknown_field',
  'the client can''t stamp submitted_at');
select pg_temp.check(public.save_client_profile('{"user_id": "00000000-0000-0000-0000-000000000000"}') ->> 'reason' = 'unknown_field',
  'nor name another user');
select pg_temp.check(public.save_client_profile('"x"') ->> 'reason' = 'invalid', 'a non-object is refused');
select pg_temp.check(public.save_client_profile('{"goals": "lose_fat"}') ->> 'reason' = 'invalid', 'a string for a list is refused');
select pg_temp.check(public.save_client_profile('{"parq_heart": "maybe"}') ->> 'reason' = 'invalid', 'a non-boolean answer is refused');
select pg_temp.check(public.save_client_profile('{"goals": [["lose_fat"]]}') ->> 'reason' = 'invalid', 'a nested list is refused');
select pg_temp.check((select goals from public.client_profiles) = '{lose_fat,mobility}', 'refused saves changed nothing');

-- Submitting needs the essentials, including every health-screen answer.
select pg_temp.check(public.save_client_profile('{"goals": ["lose_fat"]}', true) -> 'missing'
                     = '["experience", "activity_level", "parq", "days_per_week"]'::jsonb, 'submit lists what is missing');
select pg_temp.check(public.save_client_profile(('{"goals": ["lose_fat"], "experience": "new", "activity_level": "sedentary", "days_per_week": 2, '
                     || (select p from parq) || '}')::jsonb, true) -> 'missing' = '["parq"]'::jsonb,
  'one unanswered health question blocks submitting');
select pg_temp.check((public.save_client_profile(('{"goals": ["lose_fat"], "experience": "new", "activity_level": "sedentary", "days_per_week": 2, "height_cm": 168.5, "weight_kg": 72.3, "available_days": ["mon", "thu"], '
                     || (select p from parq) || ', "parq_supervision": true}')::jsonb, true) ->> 'ok')::boolean,
  'a complete intake submits');
select pg_temp.check((select submitted_at is not null and parq_flag and height_cm = 168.5 from public.client_profiles),
  'submitted with a server stamp; a yes raises the health flag');
create temp table stamp as select submitted_at from public.client_profiles;
select pg_temp.check((public.save_client_profile(('{"goals": ["lose_fat", "confidence"], "experience": "new", "activity_level": "light", "days_per_week": 3, '
                     || (select p from parq) || ', "parq_supervision": false}')::jsonb) ->> 'ok')::boolean,
  'a submitted intake can be edited later');
select pg_temp.check((select submitted_at = (select submitted_at from stamp) and not parq_flag from public.client_profiles),
  'editing keeps the first submit time; the flag follows the answers');
select pg_temp.check(public.save_client_profile('{"goals": ["confidence"]}') ->> 'reason' = 'incomplete',
  'but can''t be emptied after submitting');
select pg_temp.expect_error($$insert into public.client_profiles (user_id) values (auth.uid())$$, 'no direct inserts');
select pg_temp.expect_error($$update public.client_profiles set parq_heart = false where true$$, 'no direct updates');
select pg_temp.check((select count(*) from public.client_profiles) = 1, 'a client sees only their own answers');
reset role;

-- The team reads every client's answers and writes none.
select pg_temp.act_as('staff@a.test');
set role authenticated;
select public.switch_org(pg_temp.org('alpha'));
select pg_temp.check((select count(*) from public.client_profiles) = 2, 'staff read every client of their business');
select pg_temp.check(public.save_client_profile('{"goals": ["rehab"]}') ->> 'reason' = 'not_client', 'staff can''t save answers');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_profiles) = 2, 'the owner reads every client');
select pg_temp.check(public.save_client_profile('{"goals": ["rehab"]}') ->> 'reason' = 'not_client', 'the owner can''t save answers');
select pg_temp.expect_error($$delete from public.client_profiles where true$$, 'the owner can''t delete answers directly');
select public.remove_member(pg_temp.uid('cust2@a.test'));
reset role;
select pg_temp.check(not exists (select 1 from public.client_profiles where user_id = pg_temp.uid('cust2@a.test')),
  'removing a client deletes their health answers');

\echo 'ALL CLIENT PROFILE CHECKS PASSED'
