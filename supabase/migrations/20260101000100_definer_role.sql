-- The definer-role pattern: security-definer functions stay inside the caller's org without hand-written checks.
--
-- A function owned by postgres bypasses RLS, so every RPC would have to check org_id itself, and one forgotten
-- check leaks across tenants. Instead, RPCs are owned by app_definer: NOLOGIN, NO bypassrls, a member of
-- `authenticated`. RLS applies inside them: the RESTRICTIVE org_scope policy on every tenant table limits them to
-- current_org(), and one permissive `definer_all` policy per table gives them full access within it. An id from
-- another org is simply not found.
--
-- Rules for every later migration:
--  * `create function ... security definer` → then `alter function ... owner to app_definer`.
--  * Only identity helpers, triggers, service-role entry points and functions that must act on another org
--    (create_organization, accept_invite, join_org, delete_my_account) stay postgres-owned. They are listed in
--    supabase/tests/02_catalog_test.sql; a new one fails the tests until it has been reviewed and added there.
--  * New tenant tables: `call public.make_tenant_table('public.<table>')` (tenant-tables migration).
--
-- Live caveat: Supabase's `postgres` is not a superuser, so it needs CREATE on public for app_definer to receive
-- function ownership, and membership in app_definer to alter its functions later.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_definer') then
    create role app_definer nologin nobypassrls;
  end if;
end $$;
grant authenticated to app_definer;            -- table rights, auth.uid(), and the org_scope policies
grant app_definer to current_user;             -- lets migrations alter and replace its functions
grant usage, create on schema public to app_definer;
grant execute on all functions in schema public to app_definer;
alter default privileges in schema public grant execute on functions to app_definer;

-- The core migration revoked API writes on identity tables; definer RPCs (create_invite, update_organization …)
-- still need them, and RLS below limits them to the caller's org.
grant insert, update, delete on public.org_members, public.organizations to app_definer;

-- Identity tables have no org_id: the definer sees the caller and the members of the caller's org only.
create policy definer_all on public.profiles for all to app_definer
  using (id = auth.uid() or exists (select 1 from public.org_members m
                                     where m.user_id = profiles.id and m.org_id = public.current_org()))
  with check (id = auth.uid() or exists (select 1 from public.org_members m
                                          where m.user_id = profiles.id and m.org_id = public.current_org()));
create policy definer_all on public.org_members for all to app_definer
  using (org_id = public.current_org() or user_id = auth.uid())
  with check (org_id = public.current_org());
create policy definer_read on public.organizations for select to app_definer using (public.is_org_member(id));
create policy definer_update on public.organizations for update to app_definer
  using (id = public.current_org()) with check (id = public.current_org());
