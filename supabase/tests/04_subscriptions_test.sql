-- Subscription gating (platform_settings.subscriptions_enabled). Off by default: every business may write.
-- On: comped/active/trialing (plus grace) write; a lapsed business is read-only but can still read.

select pg_temp.check(not (select subscriptions_enabled from public.platform_settings), 'subscriptions are off by default');
select pg_temp.check((select status from public.org_subscriptions where org_id = pg_temp.org('beta')) = 'trialing'
                 and (select trial_ends_at from public.org_subscriptions where org_id = pg_temp.org('beta')) > now() + interval '13 days',
  'a new business starts a trial');

-- Lapse beta's trial long ago (beyond grace).
update public.org_subscriptions set trial_ends_at = now() - interval '30 days' where org_id = pg_temp.org('beta');

select pg_temp.act_as('owner@b.test');
set role authenticated;
select pg_temp.check(public.org_active(), 'flag off: a lapsed business still writes');
select pg_temp.expect_error($$update public.platform_settings set subscriptions_enabled = true where id$$,
  'members can''t flip the platform flag');
reset role;
select pg_temp.act_as('cust@b.test');
set role authenticated;
select pg_temp.check((public.save_client_profile('{"goals": ["endurance"], "experience": "advanced", "activity_level": "very_active", "days_per_week": 4, "parq_heart": false, "parq_chest_pain": false, "parq_dizziness": false, "parq_chronic": false, "parq_medication": false, "parq_bone_joint": false, "parq_supervision": false}') ->> 'ok')::boolean,
  'flag off: a lapsed business''s client still saves');
reset role;

update public.platform_settings set subscriptions_enabled = true where id;

select pg_temp.act_as('owner@b.test');
set role authenticated;
select pg_temp.check(not public.org_active(), 'flag on: a lapsed business is inactive');
select pg_temp.check((select count(*) from public.client_profiles) >= 1, 'a lapsed business still reads its data');
select pg_temp.expect_error($$update public.client_profiles set health_notes = 'x' where true$$, 'the API can''t write intake answers directly');
reset role;
select pg_temp.act_as('cust@b.test');
set role authenticated;
select pg_temp.expect_error($$select public.save_client_profile('{"goals": ["mobility"], "experience": "advanced", "activity_level": "very_active", "days_per_week": 4, "parq_heart": false, "parq_chest_pain": false, "parq_dizziness": false, "parq_chronic": false, "parq_medication": false, "parq_bone_joint": false, "parq_supervision": false}')$$,
  'a lapsed business can''t write through RPCs either');
select pg_temp.check((select goals from public.client_profiles) = '{endurance}', 'and the answers are unchanged');
reset role;

-- Grace period: trial ended 3 days ago, grace is 7 → still writes.
update public.org_subscriptions set trial_ends_at = now() - interval '3 days' where org_id = pg_temp.org('beta');
select pg_temp.act_as('owner@b.test');
set role authenticated;
select pg_temp.check(public.org_active(), 'inside the grace period the business still writes');
reset role;

-- Alpha: comped never lapses, and Stripe events can't un-comp it.
update public.org_subscriptions set status = 'comped', trial_ends_at = now() - interval '1 year',
       stripe_customer_id = 'cus_Alpha1' where org_id = pg_temp.org('alpha');
select pg_temp.check(not public.set_org_subscription('cus_Alpha1', 'sub_A1', 'canceled', null, null),
  'subscription events leave a comped business alone');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check(public.org_active(), 'a comped business is always active');
select pg_temp.expect_error($$select public.set_org_subscription('cus_Alpha1', 'sub_A1', 'active', null, null)$$,
  'members can''t write subscription state');
reset role;

-- Stripe-driven activation for beta.
update public.org_subscriptions set trial_ends_at = now() - interval '30 days' where org_id = pg_temp.org('beta');
select pg_temp.check(public.set_billing_customer(pg_temp.org('beta'), 'cus_Beta1') = 'cus_Beta1', 'billing customer recorded');
select pg_temp.check(public.set_billing_customer(pg_temp.org('beta'), 'cus_Other') = 'cus_Beta1', 'the first customer id wins');
select pg_temp.check(public.set_org_subscription('cus_Beta1', 'sub_B1', 'active', null, now() + interval '30 days'),
  'an active subscription is recorded');
select pg_temp.act_as('owner@b.test');
set role authenticated;
select pg_temp.check(public.org_active(), 'an active subscription writes again');
reset role;

update public.platform_settings set subscriptions_enabled = false where id;

\echo 'ALL SUBSCRIPTION CHECKS PASSED'
