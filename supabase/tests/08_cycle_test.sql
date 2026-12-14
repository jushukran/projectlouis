-- Cycle tracking: settings, day logs (validation, one row per day, server stamps), the sharing switch (RLS hides
-- a client's cycle data from staff AND owner), guidance (team writes, clients read), removal cascade.
-- Fixture from 03: cust@a.test logged yesterday (medium, cramps + bloating, 36.45 °C); sharing on by default.

select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('cust4@a.test', 'customer');
reset role;
select pg_temp.new_user('cust4@a.test', 'Cass Client');

-- ───────────────────────── Defaults: shared with the team ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_days where user_id = pg_temp.uid('cust@a.test')) = 1
                 and (select share_with_team and status is null from public.cycle_settings where user_id = pg_temp.uid('cust@a.test')),
  'logging a day creates settings with sharing on; the owner sees the log');
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_days where user_id = pg_temp.uid('cust@a.test')) = 1, 'staff see a shared log');
select pg_temp.check(public.log_cycle_day(current_date, 'light', null, null, null, null) ->> 'reason' = 'not_client'
                 and public.save_cycle_settings('regular', null, true) ->> 'reason' = 'not_client', 'the team can''t log for themselves');
reset role;

-- ───────────────────────── Logging ─────────────────────────

select pg_temp.act_as('cust4@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_days) = 0, 'another client of the same business sees no one else''s log');
select pg_temp.check(public.log_cycle_day(current_date + 2, 'light', null, null, null, null) ->> 'field' = 'day', 'no logging past tomorrow');
select pg_temp.check(public.log_cycle_day(current_date - 731, 'light', null, null, null, null) ->> 'field' = 'day', 'no logging over two years back');
select pg_temp.check(public.log_cycle_day(current_date, 'gushing', null, null, null, null) ->> 'field' = 'flow', 'unknown flow refused');
select pg_temp.check(public.log_cycle_day(current_date, null, '{sneezing}', null, null, null) ->> 'field' = 'symptoms', 'unknown symptom refused');
select pg_temp.check(public.log_cycle_day(current_date, null, '{{cramps}}', null, null, null) ->> 'field' = 'symptoms', 'nested symptom list refused');
select pg_temp.check(public.log_cycle_day(current_date, null, null, 'slimy', null, null) ->> 'field' = 'mucus', 'unknown mucus type refused');
select pg_temp.check(public.log_cycle_day(current_date, null, null, null, 'maybe', null) ->> 'field' = 'lh_test', 'unknown LH result refused');
select pg_temp.check(public.log_cycle_day(current_date, null, null, null, null, 33.9) ->> 'field' = 'bbt_c', 'BBT below 34 °C refused');
select pg_temp.check(public.log_cycle_day(current_date, null, null, null, null, 1000) ->> 'field' = 'bbt_c', 'BBT overflow refused');
select pg_temp.check((select count(*) from public.cycle_days) = 0, 'refused logs write nothing');

select pg_temp.check((public.log_cycle_day(current_date, 'heavy', '{mood_low,cramps,cramps}', 'sticky', 'negative', 36.456) ->> 'ok')::boolean,
  'a client logs today');
select pg_temp.check((public.log_cycle_day(current_date, 'medium', '{cramps,acne}', null, 'positive', 36.456) ->> 'ok')::boolean,
  'logging the same day again replaces it');
select pg_temp.check((select count(*) from public.cycle_days) = 1, 'one row per client per day');
select pg_temp.check((select flow = 'medium' and symptoms = '{acne,cramps}' and mucus is null and lh_test = 'positive' and bbt_c = 36.46
                        from public.cycle_days), 'the whole day is replaced; symptoms deduplicated and sorted; BBT to 2 decimals');
select pg_temp.check((select updated_at > created_at and updated_at <= now() from public.cycle_days), 'server stamps the update');
select pg_temp.check((select share_with_team from public.cycle_settings), 'the first log creates settings, shared');
select pg_temp.expect_error($$update public.cycle_days set flow = 'light' where day = current_date$$, 'no direct writes to logs');
select pg_temp.expect_error($$insert into public.cycle_days (user_id, day, flow) values (auth.uid(), current_date - 5, 'light')$$,
  'no direct inserts into logs');
select pg_temp.expect_error($$update public.cycle_settings set share_with_team = true where user_id = auth.uid()$$,
  'no direct writes to settings');
select pg_temp.check((public.log_cycle_day(current_date - 1, null, '{headache}', null, null, null) ->> 'ok')::boolean, 'log yesterday');
select pg_temp.check((public.log_cycle_day(current_date - 1, null, '{}', null, null, null) ->> 'deleted')::boolean, 'clear yesterday');
select pg_temp.check((select count(*) from public.cycle_days) = 1, 'an empty day deletes its row');

-- Settings.
select pg_temp.check(public.save_cycle_settings('regular', 'pregnant', true) ->> 'field' = 'reason', 'a reason only with not_applicable');
select pg_temp.check(public.save_cycle_settings('sometimes', null, true) ->> 'field' = 'status', 'unknown status refused');
select pg_temp.check(public.save_cycle_settings('regular', null, null) ->> 'field' = 'share', 'share must be set');
select public.save_cycle_settings('not_applicable', 'hormonal_contraception', true);
select pg_temp.check((select status = 'not_applicable' and reason = 'hormonal_contraception' from public.cycle_settings),
  'a client without a cycle says so (no predictions)');
select public.save_cycle_settings('irregular', null, true);
select pg_temp.check((select status = 'irregular' and reason is null from public.cycle_settings), 'changing status clears the reason');
reset role;

-- ───────────────────────── The sharing switch ─────────────────────────

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((public.save_cycle_settings('regular', null, false) ->> 'ok')::boolean, 'a client turns sharing off');
select pg_temp.check((select count(*) from public.cycle_days) = 1 and (select count(*) from public.cycle_settings) = 1,
  'the client still sees their own log and settings');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_days where user_id = pg_temp.uid('cust@a.test')) = 0
                 and (select count(*) from public.cycle_settings where user_id = pg_temp.uid('cust@a.test')) = 0,
  'sharing off: the owner sees none of their logs or settings');
select pg_temp.check((select count(*) from public.cycle_days where user_id = pg_temp.uid('cust4@a.test')) = 1,
  'the owner still sees other clients who share');
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_days where user_id = pg_temp.uid('cust@a.test')) = 0
                 and (select count(*) from public.cycle_settings where user_id = pg_temp.uid('cust@a.test')) = 0,
  'sharing off: staff see none of their logs or settings');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select public.log_cycle_day(current_date - 2, 'light', null, null, null, null);
select pg_temp.check((select not share_with_team from public.cycle_settings), 'logging again keeps sharing off');
select public.save_cycle_settings('regular', null, true);
reset role;
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_days where user_id = pg_temp.uid('cust@a.test')) = 2,
  'sharing back on: staff see the logs again');
reset role;

-- ───────────────────────── Guidance ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.cycle_guidance) = 12, 'the team sees the 12 blocks the owner seeded (03)');
update public.cycle_guidance set body = 'Eat the rainbow.' where phase = 'follicular' and topic = 'nutrition';
select pg_temp.check((select body from public.cycle_guidance where phase = 'follicular' and topic = 'nutrition') = 'Eat the rainbow.',
  'staff edit guidance');
update public.cycle_guidance set updated_at = '2000-01-01' where phase = 'luteal' and topic = 'training';
select pg_temp.check((select updated_at > '2001-01-01' from public.cycle_guidance where phase = 'luteal' and topic = 'training'),
  'the server stamps guidance edits');
select pg_temp.expect_error($$insert into public.cycle_guidance (phase, topic, title, body) values ('luteal', 'training', 'Again', 'x')$$,
  'one block per phase and topic');
select pg_temp.expect_error($$update public.cycle_guidance set phase = 'winter' where topic = 'training'$$, 'unknown phase refused');
select pg_temp.check(public.seed_cycle_guidance() ->> 'reason' = 'not_owner', 'staff can''t seed guidance');
reset role;

select pg_temp.act_as('cust4@a.test');
set role authenticated;
select pg_temp.check((select body from public.cycle_guidance where phase = 'follicular' and topic = 'nutrition') = 'Eat the rainbow.',
  'clients read the business''s guidance');
update public.cycle_guidance set body = 'hacked' where phase = 'follicular';
delete from public.cycle_guidance where phase = 'luteal';
reset role;
select pg_temp.check((select count(*) from public.cycle_guidance where org_id = pg_temp.org('alpha') and body = 'hacked') = 0
                 and (select count(*) from public.cycle_guidance where org_id = pg_temp.org('alpha')) = 12,
  'clients can''t change or delete guidance');

select pg_temp.act_as('owner@a.test');
set role authenticated;
delete from public.cycle_guidance where phase = 'luteal' and topic = 'self_care';
select pg_temp.check((public.seed_cycle_guidance() ->> 'added')::int = 1, 'the owner re-seeds');
select pg_temp.check((select body from public.cycle_guidance where phase = 'follicular' and topic = 'nutrition') = 'Eat the rainbow.',
  'the owner re-seeds a deleted block; edited blocks are kept');
reset role;

-- A brand-new business starts empty until its owner seeds.
select pg_temp.new_user('owner@c.test', 'Cat Owner');
select pg_temp.act_as('owner@c.test');
set role authenticated;
select public.create_organization('Gamma', 'gamma', 'UTC');
select pg_temp.check((select count(*) from public.cycle_guidance) = 0, 'a new business has no guidance yet');
select pg_temp.check((public.seed_cycle_guidance() ->> 'added')::int = 12, 'its owner seeds the 12 defaults');
reset role;

-- ───────────────────────── Removal ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.remove_member(pg_temp.uid('cust4@a.test'));
reset role;
select pg_temp.check((select count(*) from public.cycle_days where user_id = pg_temp.uid('cust4@a.test')) = 0
                 and (select count(*) from public.cycle_settings where user_id = pg_temp.uid('cust4@a.test')) = 0,
  'removing a client deletes their cycle data');

\echo 'ALL CYCLE CHECKS PASSED'
