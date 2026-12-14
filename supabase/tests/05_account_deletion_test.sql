-- delete_my_account: owners are refused; members without records are deleted; with records, anonymised.

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.expect_error($$select public.delete_my_account()$$, 'an owner can''t delete their account in the app');
reset role;

select pg_temp.new_user('leaver@a.test', 'Lee Leaver');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('leaver2@a.test', 'staff');
reset role;
select pg_temp.new_user('leaver2@a.test', 'Lou Leaver');

select pg_temp.act_as('leaver2@a.test');
set role authenticated;
select pg_temp.check(public.delete_my_account() = 'deleted', 'a member with no records is deleted');
reset role;
select pg_temp.check(not exists (select 1 from auth.users where email = 'leaver2@a.test')
                 and not exists (select 1 from public.profiles where email = 'leaver2@a.test'),
  'the auth user and profile are gone');

-- An app that must keep records redefines account_has_records; then the account is anonymised and banned.
create or replace function public.account_has_records(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$ select true $$;
insert into auth.sessions (user_id) values (pg_temp.uid('leaver@a.test'));
select pg_temp.act_as('leaver@a.test');
set role authenticated;
select pg_temp.check(public.delete_my_account() = 'deactivated', 'a member with records is anonymised instead');
reset role;
select pg_temp.check(
  (select email like 'deleted-%@invalid' and phone is null and deactivated_at is not null
     from public.profiles where full_name = 'Lee Leaver'),
  'profile email replaced, phone cleared, marked deactivated');
select pg_temp.check(
  (select banned_until > now() + interval '100 years' and encrypted_password = '' from auth.users
    where email like 'deleted-%@invalid'),
  'auth user banned with no password');
select pg_temp.check(not exists (select 1 from auth.sessions s join auth.users u on u.id = s.user_id
                                  where u.email like 'deleted-%@invalid'), 'their sessions are revoked');
create or replace function public.account_has_records(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$ select false $$;

\echo 'ALL ACCOUNT DELETION CHECKS PASSED'
