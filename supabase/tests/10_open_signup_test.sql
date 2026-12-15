-- Open sign-up (organizations.open_signup): a business's link makes new people clients instead of pending.

select pg_temp.act_as('staff@a.test');
set role authenticated;
select public.switch_org(pg_temp.org('alpha'));
select pg_temp.check(public.set_open_signup(true) ->> 'reason' = 'owner_only', 'staff can''t open sign-up');
reset role;
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(public.set_open_signup(true) ->> 'reason' = 'owner_only', 'a client can''t open sign-up');
select pg_temp.expect_error($$update public.organizations set open_signup = true where true$$, 'no direct writes to the flag');
reset role;
select pg_temp.check(not (select open_signup from public.organizations where slug = 'alpha'), 'closed by default');

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.set_open_signup(true) ->> 'ok')::boolean, 'the owner opens sign-up');
reset role;
select pg_temp.check((select open_signup from public.organizations where slug = 'alpha')
                 and not (select open_signup from public.organizations where slug = 'beta'),
  'only the owner''s own business opened');

select pg_temp.new_user('free@a.test', 'Fran Free', 'alpha');
select pg_temp.check((select role from public.org_members where user_id = pg_temp.uid('free@a.test')) = 'customer',
  'open business: a link sign-up becomes a client');
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check(public.my_role() = 'customer' and not public.is_team(), 'as a client only, never team');
reset role;

select pg_temp.new_user('closed@b.test', null, 'beta');
select pg_temp.check((select role from public.org_members where user_id = pg_temp.uid('closed@b.test')) = 'pending',
  'closed business: a link sign-up still waits as pending');

-- Someone pending at a business that later opens: joining again through the link makes them a client.
select pg_temp.act_as('owner@b.test');
set role authenticated;
select public.set_open_signup(true);
reset role;
select pg_temp.act_as('closed@b.test');
set role authenticated;
select public.join_org('beta');
select pg_temp.check(public.my_role() = 'customer', 'pending → client after the business opens');
reset role;
-- join_org never lowers or swaps a real role.
select pg_temp.act_as('staff@b.test');
set role authenticated;
select public.join_org('beta');
select pg_temp.check(public.my_role() = 'staff', 'join_org leaves staff as staff');
reset role;

select pg_temp.act_as('owner@b.test');
set role authenticated;
select public.set_open_signup(false);
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.set_open_signup(false);
reset role;
select pg_temp.check(not exists (select 1 from public.organizations where open_signup), 'both closed again');

\echo 'ALL OPEN SIGN-UP CHECKS PASSED'
