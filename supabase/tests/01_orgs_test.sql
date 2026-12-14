-- Identity, businesses, invites and team management. Builds the fixture later files reuse:
--   org `alpha`: owner@a.test (owner), staff@a.test (staff), cust@a.test (customer, onboarded: a client_profiles row)
--   org `beta`:  owner@b.test (owner), staff@b.test (staff), cust@b.test (customer, onboarded)

-- ───────────────────────── Signup and starting a business ─────────────────────────

select pg_temp.new_user('owner@a.test', 'Alice Owner');
select pg_temp.check((select full_name from public.profiles where id = pg_temp.uid('owner@a.test')) = 'Alice Owner',
  'signup creates the profile with its name');
select pg_temp.check(not exists (select 1 from public.org_members where user_id = pg_temp.uid('owner@a.test')),
  'a plain signup joins no business (roles are never self-selected)');

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check(public.my_role() is null and public.current_org() is null, 'no business yet: no role, no org');
select public.create_organization('Alpha Co', 'alpha', 'America/Toronto');
select pg_temp.check(public.my_role() = 'owner', 'the creator owns the new business');
select pg_temp.check((select name from public.organizations where id = public.current_org()) = 'Alpha Co',
  'and is switched to it');
select pg_temp.expect_error($$select public.create_organization('Alpha Two', 'alpha-two', 'UTC')$$,
  'one new business per hour');
reset role;

select pg_temp.new_user('owner@b.test', 'Bob Owner');
select pg_temp.act_as('owner@b.test');
set role authenticated;
select pg_temp.expect_error($$select public.create_organization('Beta', 'alpha', 'UTC')$$, 'links are unique');
select pg_temp.expect_error($$select public.create_organization('Beta', 'Bad Slug!', 'UTC')$$, 'links are validated');
select pg_temp.expect_error($$select public.create_organization('Beta', 'beta', 'Mars/Base')$$, 'time zones are validated');
select public.create_organization('Beta Inc', 'beta', 'UTC');
select pg_temp.check(public.is_owner(), 'second business, second owner');
reset role;

-- ───────────────────────── Invites ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('Staff@A.test', 'staff');
select public.create_invite('cust@a.test', 'customer');
select pg_temp.check((select count(*) from public.org_invites) = 2, 'owner sees their open invites');
select pg_temp.expect_error($$select public.create_invite('x@a.test', 'owner')$$, 'invites can''t hand out ownership');
select pg_temp.expect_error($$insert into public.org_invites (email, role) values ('y@a.test', 'staff')$$,
  'invites are written only through create_invite');
reset role;

-- New signup with an invited email joins directly with the invited role (email match is case-insensitive).
select pg_temp.new_user('staff@a.test', 'Sam Staff');
select pg_temp.check((select role from public.org_members where user_id = pg_temp.uid('staff@a.test')
                       and org_id = pg_temp.org('alpha')) = 'staff', 'invited signup joins as staff');

-- Existing user accepts in the app.
select pg_temp.new_user('cust@a.test', 'Cara Customer');
select pg_temp.check((select role from public.org_members where user_id = pg_temp.uid('cust@a.test')) = 'customer',
  'invited signup joins as customer');

select pg_temp.act_as('owner@b.test');
set role authenticated;
select public.create_invite('staff@b.test', 'staff');
select public.create_invite('cust@b.test', 'customer');
select public.create_invite('staff@a.test', 'staff');   -- staff@a.test will work for both businesses
reset role;
select pg_temp.new_user('staff@b.test', 'Ben Staff');
select pg_temp.new_user('cust@b.test', 'Cole Customer');

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.my_invites()) = 1, 'a member sees invites for their email');
select pg_temp.check(public.current_org() = pg_temp.org('alpha'), 'still acting in alpha before accepting');
select public.accept_invite((select id from public.my_invites()));
select pg_temp.check(public.current_org() = pg_temp.org('beta') and public.my_role() = 'staff',
  'accepting joins and switches to the inviting business');
select public.switch_org(pg_temp.org('alpha'));
select pg_temp.check(public.my_role() = 'staff' and public.current_org() = pg_temp.org('alpha'), 'switch_org goes back');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.expect_error($$select public.accept_invite((select id from public.org_invites limit 1))$$,
  'nobody accepts an invite for another email');
select pg_temp.expect_error($$select public.switch_org(pg_temp.org('beta'))$$, 'can''t switch to a business you''re not in');
select pg_temp.expect_error($$select public.create_invite('z@a.test', 'staff')$$, 'customers can''t invite');
reset role;

-- ───────────────────────── Profile allowlist ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
update public.profiles set full_name = 'Sam S.', phone = '555-0100' where id = auth.uid();
select pg_temp.check((select full_name from public.profiles where id = auth.uid()) = 'Sam S.', 'users edit their own name and phone');
select pg_temp.expect_error($$update public.profiles set email = 'boss@a.test' where id = auth.uid()$$,
  'users can''t change their email on the profile');
select pg_temp.expect_error($$update public.profiles set deactivated_at = now() where id = auth.uid()$$,
  'users can''t change other profile columns (allowlist)');
update public.profiles set full_name = 'hacked' where id = pg_temp.uid('owner@b.test');
reset role;
select pg_temp.check((select full_name from public.profiles where email = 'owner@b.test') = 'Bob Owner',
  'users can''t edit someone else''s profile');
set role authenticated;
update public.profiles set active_org_id = pg_temp.org('beta') where id = auth.uid();
select pg_temp.check(public.current_org() = pg_temp.org('beta'), 'active org may be set directly to an org you belong to');
select public.switch_org(pg_temp.org('alpha'));
select pg_temp.expect_error($$update public.org_members set role = 'owner' where user_id = auth.uid()$$,
  'nobody writes memberships directly');
reset role;

-- ───────────────────────── Team management ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.expect_error($$select public.set_member_role(pg_temp.uid('cust@a.test'), 'staff')$$, 'staff can''t change roles');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.expect_error($$select public.set_member_role(auth.uid(), 'staff')$$, 'owner can''t demote themselves');
select pg_temp.expect_error($$select public.leave_org()$$, 'the last owner can''t leave');
select pg_temp.expect_error($$select public.set_member_role(pg_temp.uid('staff@b.test'), 'staff')$$,
  'owner can''t change roles in another business');
select pg_temp.check((select count(*) from public.org_people) = 3, 'org_people lists the current business''s members');
select pg_temp.check((select count(*) from public.profiles) = 3, 'the team sees only their business''s profiles');
reset role;

-- Promote and demote round-trip; a second owner lets the first leave.
select pg_temp.new_user('temp@a.test');
select pg_temp.act_as('temp@a.test');
set role authenticated;
select public.join_org('alpha');
select pg_temp.check(public.my_role() = 'pending', 'joining from a public link gives pending, never a real role');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.set_member_role(pg_temp.uid('temp@a.test'), 'owner');
select pg_temp.check((select role from public.org_people where id = pg_temp.uid('temp@a.test')) = 'owner', 'owner promotes');
select public.set_member_role(pg_temp.uid('temp@a.test'), 'staff');
select public.remove_member(pg_temp.uid('temp@a.test'));
select pg_temp.check(not exists (select 1 from public.org_people where id = pg_temp.uid('temp@a.test')), 'owner removes a member');
reset role;
select pg_temp.act_as('temp@a.test');
set role authenticated;
select pg_temp.check(public.current_org() is null, 'a removed member has no current business (sees nothing)');
reset role;

-- Signup from a public link (metadata org_slug) → pending in that business.
select pg_temp.new_user('walkin@b.test', null, 'beta');
select pg_temp.check((select role from public.org_members where user_id = pg_temp.uid('walkin@b.test')) = 'pending',
  'signup from a business link joins as pending');

-- ───────────────────────── Fixture: client intake answers ─────────────────────────

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((public.save_client_profile($j${"goals": ["lose_fat"], "experience": "beginner",
  "activity_level": "light", "days_per_week": 3, "parq_heart": false, "parq_chest_pain": false, "parq_dizziness": false,
  "parq_chronic": false, "parq_medication": false, "parq_bone_joint": false, "parq_supervision": false}$j$, true)
  ->> 'ok')::boolean, 'a client finishes onboarding');
reset role;
select pg_temp.act_as('cust@b.test');
set role authenticated;
select pg_temp.check((public.save_client_profile($j${"goals": ["get_stronger"], "experience": "advanced",
  "activity_level": "very_active", "days_per_week": 5, "parq_heart": false, "parq_chest_pain": false,
  "parq_dizziness": false, "parq_chronic": false, "parq_medication": false, "parq_bone_joint": true,
  "parq_supervision": false}$j$, true) ->> 'ok')::boolean, 'a client in the other business finishes onboarding');
reset role;

\echo 'ALL ORG CHECKS PASSED'
