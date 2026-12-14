-- Cross-org leak test (the "must never break" invariant). Uses the fixture from 01: businesses alpha and beta.
-- Every role of one business tries to read, write and reference the other's rows, directly and through RPCs.
-- Reads must return nothing foreign; afterwards a digest of the victim's rows must be unchanged.
-- Mirrored both ways (beta attacks alpha, alpha attacks beta) to catch one-directional bugs.
-- When you add a tenant table or RPC, add its attack to pg_temp.attack() below.

-- Rows of each tenant table (and identity table) the caller can see that are NOT in the caller's current org.
create function pg_temp.foreign_rows() returns table (tbl text, n bigint) language plpgsql as $$
declare
  t text;
begin
  for t in select c.relname::text from pg_class c
             join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1
  loop
    tbl := t;
    -- A user may see their OWN memberships in other businesses (the business switcher needs them).
    execute format('select count(*) from public.%I x where x.org_id is distinct from public.current_org()'
                   || case when t = 'org_members' then ' and x.user_id <> auth.uid()' else '' end, t) into n;
    return next;
  end loop;
  tbl := 'organizations';
  select count(*) into n from public.organizations where id is distinct from public.current_org()
     and not public.is_org_member(id);
  return next;
  tbl := 'profiles';
  select count(*) into n from public.profiles p where p.id <> auth.uid()
     and not exists (select 1 from public.org_members m where m.user_id = p.id and m.org_id = public.current_org());
  return next;
  tbl := 'org_people';
  select count(*) into n from public.org_people o
   where not exists (select 1 from public.org_members m where m.user_id = o.id and m.org_id = public.current_org());
  return next;
end $$;

-- Fingerprint of every row of one org: tenant tables, its organization row, memberships and members' profiles.
create function pg_temp.digest(p_org uuid) returns text language plpgsql as $$
declare
  t text;
  v text := '';
  d text;
begin
  for t in select c.relname::text from pg_class c
             join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1
  loop
    execute format('select md5(coalesce(string_agg(x::text, '','' order by x::text), '''')) from public.%I x
                     where org_id = $1', t) into d using p_org;
    v := v || t || ':' || d || ';';
  end loop;
  select v || (select o::text from public.organizations o where o.id = p_org)
           || md5(coalesce(string_agg(m::text || p::text, ',' order by m::text), ''))
    into v from public.org_members m join public.profiles p on p.id = m.user_id where m.org_id = p_org;
  return v;
end $$;

-- Runs an attack; errors and refusals are both fine (the digest decides).
create function pg_temp.try(p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
exception when others then
  null;
end $$;

-- Every write path, aimed at the victim org's ids (looked up before `set role`, passed in as text).
create function pg_temp.attack(p_profile text, p_member text, p_invite text, p_org text) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$update public.client_profiles set health_notes = 'pwned' where id = %L$q$, p_profile));
  perform pg_temp.try(format($q$delete from public.client_profiles where id = %L$q$, p_profile));
  perform pg_temp.try(format($q$insert into public.client_profiles (org_id, user_id) values (%L, %L)$q$, p_org, p_member));
  -- save_client_profile writes only the caller's own row in the caller's org; try to steer it at the victim.
  -- (Onboarded attackers are refused as incomplete, so their own org's digest stays put too.)
  perform pg_temp.try(format($q$select public.save_client_profile(%L, false)$q$,
                             jsonb_build_object('org_id', p_org, 'user_id', p_member, 'goals', array['rehab'])));
  perform pg_temp.try(format($q$select public.set_member_role(%L, 'customer')$q$, p_member));
  perform pg_temp.try(format($q$select public.remove_member(%L)$q$, p_member));
  perform pg_temp.try(format($q$select public.revoke_invite(%L)$q$, p_invite));
  perform pg_temp.try(format($q$select public.switch_org(%L)$q$, p_org));
  perform pg_temp.try(format($q$update public.organizations set name = 'pwned' where id = %L$q$, p_org));
  perform pg_temp.try(format($q$update public.profiles set full_name = 'pwned' where id = %L$q$, p_member));
  perform pg_temp.try(format($q$insert into storage.objects (bucket_id, name) values ('org-assets', %L)$q$, p_org || '/logo.png'));
end $$;

grant execute on function pg_temp.foreign_rows(), pg_temp.try(text), pg_temp.attack(text, text, text, text) to authenticated;

-- Victim targets, read as postgres.
create temp table target (org text primary key, profile text, member text, invite text, org_id text);
grant select on target to authenticated;
insert into target
select s, (select id::text from public.client_profiles where org_id = pg_temp.org(s) limit 1),
       -- A member of this business only (staff@a.test is in both, so the other owner may legitimately manage them).
       (select m.user_id::text from public.org_members m where m.org_id = pg_temp.org(s) and m.role = 'customer'
           and not exists (select 1 from public.org_members o where o.user_id = m.user_id and o.org_id <> m.org_id)
         order by m.created_at limit 1),
       null, pg_temp.org(s)::text
  from unnest(array['alpha', 'beta']) s;
-- An open invite in each org to try to revoke.
select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('pending-a@x.test', 'staff');
reset role;
select pg_temp.act_as('owner@b.test');
set role authenticated;
select public.create_invite('pending-b@x.test', 'staff');
reset role;
update target set invite = (select id::text from public.org_invites where org_id = target.org_id::uuid and accepted_at is null limit 1)
 where org is not null;
select pg_temp.check((select count(*) from target where profile is not null and member is not null and invite is not null) = 2,
  'fixture: both businesses have a client profile, a single-business member and an open invite');

create temp table before as select org, pg_temp.digest(org_id::uuid) as d from target;

-- ───────────────────────── Reads ─────────────────────────

do $$
declare
  e text;
  r record;
begin
  foreach e in array array['owner@a.test', 'staff@a.test', 'cust@a.test',
                           'owner@b.test', 'staff@b.test', 'cust@b.test', 'walkin@b.test'] loop
    perform pg_temp.act_as(e);
    set local role authenticated;
    for r in select * from pg_temp.foreign_rows() where n > 0 loop
      raise exception 'FAIL: % sees % foreign rows in %', e, r.n, r.tbl;
    end loop;
    reset role;
  end loop;
end $$;
select pg_temp.check(true, 'no role in either business sees a row of the other (every tenant table, profiles, orgs)');

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_profiles) = 1
                 and (select user_id from public.client_profiles) = auth.uid(), 'a client sees only their own intake answers');
select pg_temp.check((select count(*) from public.profiles) = 1, 'a customer sees only their own profile');
reset role;

select pg_temp.act_as('walkin@b.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_profiles) = 0, 'a pending member sees no intake answers');
select pg_temp.check(public.save_client_profile('{"goals": ["rehab"]}') ->> 'reason' = 'not_client',
  'a pending member can''t write intake answers');
reset role;

-- One person in two businesses sees only the current one.
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_profiles where user_id = pg_temp.uid('cust@b.test')) = 0
                 and (select count(*) from public.client_profiles) = 1, 'two-business staff in alpha: only alpha''s client');
select public.switch_org(pg_temp.org('beta'));
select pg_temp.check((select count(*) from public.client_profiles where user_id = pg_temp.uid('cust@a.test')) = 0
                 and (select count(*) from public.client_profiles where user_id = pg_temp.uid('cust@b.test')) = 1,
  'after switching: only beta''s client');
select public.switch_org(pg_temp.org('alpha'));
reset role;

-- ───────────────────────── Writes, both directions ─────────────────────────

do $$
declare
  e text;
  t target;
begin
  foreach e in array array['owner@b.test', 'staff@b.test', 'cust@b.test', 'walkin@b.test'] loop
    select * into t from target where org = 'alpha';
    perform pg_temp.act_as(e);
    set local role authenticated;
    perform pg_temp.attack(t.profile, t.member, t.invite, t.org_id);
    reset role;
  end loop;
  -- Not staff@a.test: they are legitimately staff of beta too.
  foreach e in array array['owner@a.test', 'cust@a.test'] loop
    select * into t from target where org = 'beta';
    perform pg_temp.act_as(e);
    set local role authenticated;
    perform pg_temp.attack(t.profile, t.member, t.invite, t.org_id);
    reset role;
  end loop;
end $$;

select pg_temp.check((select d from before where org = 'alpha') = pg_temp.digest(pg_temp.org('alpha')),
  'beta''s owner, staff, customer and pending member changed nothing in alpha');
select pg_temp.check((select d from before where org = 'beta') = pg_temp.digest(pg_temp.org('beta')),
  'alpha''s owner and customer changed nothing in beta');
select pg_temp.check(not exists (select 1 from storage.objects where bucket_id = 'org-assets'),
  'nobody uploaded into another business''s logo folder');

-- Positive control: the same attack by the victim's own owner does change things (the attack isn't a no-op).
-- Rolled back, so later test files keep the fixture.
begin;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.attack((select profile from target where org = 'alpha'), (select member from target where org = 'alpha'),
                      (select invite from target where org = 'alpha'), (select org_id from target where org = 'alpha'));
reset role;
select pg_temp.check((select d from before where org = 'alpha') <> pg_temp.digest(pg_temp.org('alpha')),
  'positive control: alpha''s own owner can make those changes');
rollback;

\echo 'ALL CROSS-ORG CHECKS PASSED'
