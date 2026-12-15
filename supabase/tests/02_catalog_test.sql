-- Catalog checks: rules every migration must follow, checked on the final schema so a NEW table or function
-- that skips them fails here. When one fails for something new: fix the migration, or (for security-definer
-- functions) review it by hand and add it to the reviewed list below with a reason.

select pg_temp.check(
  (select not rolsuper and not rolbypassrls and not rolcanlogin from pg_roles where rolname = 'app_definer'),
  'app_definer cannot log in and does not bypass RLS');

select pg_temp.check(
  not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
                 and not c.relrowsecurity),
  'every public table has row-level security on');

select pg_temp.check(
  not exists (select 1 from pg_policies where schemaname = 'public' and 'public' = any (roles)),
  'no policy applies to PUBLIC (write `to authenticated`)');

select pg_temp.check(
  not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
                 and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                                    and p.roles = '{app_definer}')),
  'every public table has an app_definer policy');

-- Tenant tables: anything with org_id except the identity/billing tables that predate make_tenant_table.
create temp view tenant_tables as
select c.relname::text as t from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
   and c.relname not in ('org_members', 'org_subscriptions');

select pg_temp.check((select count(*) from tenant_tables) >= 2, 'tenant tables found (org_invites, client_profiles, …)');

select pg_temp.check(
  not exists (select 1 from tenant_tables tt
               where (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = tt.t
                         and (p.policyname, p.permissive) in (('org_scope', 'RESTRICTIVE'), ('org_active_insert', 'RESTRICTIVE'),
                                                              ('org_active_update', 'RESTRICTIVE'), ('org_active_delete', 'RESTRICTIVE'),
                                                              ('definer_all', 'PERMISSIVE'))) <> 5),
  'every tenant table went through make_tenant_table (org_scope, org_active_*, definer_all)');

select pg_temp.check(
  not exists (select 1 from pg_policies p join tenant_tables tt on tt.t = p.tablename
               where p.schemaname = 'public' and p.policyname = 'org_scope'
                 and (p.qual not like '%current_org()%' or p.with_check not like '%current_org()%')),
  'every org_scope policy pins rows to current_org()');

-- One FK path per column: a second FK on the same column makes PostgREST embeds ambiguous (PGRST201).
select pg_temp.check(
  not exists (select 1 from pg_constraint c1 join pg_constraint c2
                on c1.conrelid = c2.conrelid and c1.oid < c2.oid and c1.contype = 'f' and c2.contype = 'f'
               join pg_attribute a on a.attrelid = c1.conrelid and a.attname <> 'org_id'
                 and a.attnum = any (c1.conkey) and a.attnum = any (c2.conkey)
               where c1.connamespace = 'public'::regnamespace),
  'no column has two foreign keys');

-- ───────────────────────── Functions ─────────────────────────

-- Functions that belong to extensions (pgcrypto lands in public locally; Supabase keeps it in `extensions`).
create temp view own_functions as
select p.* from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');

-- Postgres-owned security-definer functions bypass RLS. Each one here was reviewed by hand:
--  identity helpers (caller's own rows) · triggers · service-role writers · cross-org entry points
--  (create_organization, invites, join_org) · delete_my_account (auth.users) · public org page.
select pg_temp.check(
  not exists (
    select 1 from own_functions p
     where p.prosecdef
       and pg_get_userbyid(p.proowner) <> 'app_definer'
       and p.prorettype <> 'event_trigger'::regtype
       and p.proname not in (
         'current_org', 'is_org_member', 'my_role', 'is_owner', 'is_team', 'switch_org',
         'guard_profile', 'guard_last_owner', 'handle_new_user', 'org_subscription_trial',
         'org_active', 'set_billing_customer', 'set_org_subscription',
         'join_member', 'caller_email', 'link_role', 'my_invites', 'accept_invite', 'join_org', 'create_organization',
         'slug_taken', 'org_public', 'account_has_records', 'delete_my_account')),
  'every security-definer function runs as app_definer unless reviewed');

\o
select p.proname as anon_executable from own_functions p
 where has_function_privilege('anon', p.oid, 'execute')
   and p.proname not in ('org_public');
\o /dev/null
select pg_temp.check(
  not exists (select 1 from own_functions p
               where has_function_privilege('anon', p.oid, 'execute')
                 and p.proname not in ('org_public')),
  'anonymous visitors can execute only org_public');

select pg_temp.check(
  not exists (select 1 from own_functions p
               where has_function_privilege('authenticated', p.oid, 'execute')
                 and (p.prorettype = 'trigger'::regtype
                      or p.proname in ('join_member', 'caller_email', 'link_role', 'make_tenant_table', 'account_has_records',
                                       'cycle_guidance_defaults',
                                       'slug_taken', 'set_billing_customer', 'set_org_subscription'))),
  'internal helpers and trigger functions are not callable from the API');

-- Supabase loads pg_safeupdate for API requests: UPDATE/DELETE without WHERE fails, even inside definer
-- functions. Local Postgres doesn't load it, so scan every plpgsql body instead.
create temp view unguarded as
select p.proname, s.stmt
from pg_proc p
cross join lateral (
  select m[1] as stmt
  from regexp_matches(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'),
                      '((?:\mupdate\s+[\w.]+\s+set\M|\mdelete\s+from\M)[^;]*;)', 'gi') as m
) s
where p.pronamespace = 'public'::regnamespace
  and p.prolang = (select oid from pg_language where lanname = 'plpgsql')
  and s.stmt !~* '\mwhere\M';
\o
select proname, left(regexp_replace(stmt, '\s+', ' ', 'g'), 120) as statement from unguarded;
\o /dev/null
select pg_temp.check((select count(*) from unguarded) = 0, 'every UPDATE/DELETE in a function has a WHERE (pg_safeupdate)');

\echo 'ALL CATALOG CHECKS PASSED'
