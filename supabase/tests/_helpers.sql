-- Loaded before every NN_*_test.sql (same psql session; pg_temp functions vanish when the file ends).
--   check(cond, what)        fails the run unless cond is true
--   expect_error(sql, what)  fails unless the statement raises
--   act_as(email)            sets the JWT subject; '' = anonymous. Then `set role authenticated` to apply RLS.
--   uid(email) / org(slug)   look ids up (do it BEFORE `set role authenticated`: RLS hides them afterwards)
--   new_user(email, name, org_slug)  signs a user up through the real auth.users trigger
-- Assertions inside `do $$ … $$` blocks: `raise exception` fails the run.

\set QUIET on
\o /dev/null
set client_min_messages = warning;

create function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FAIL: %', p_what; end if;
  raise notice 'ok   %', p_what;
end $$;

create function pg_temp.expect_error(p_sql text, p_what text) returns void language plpgsql as $$
declare
  v_msg text;
begin
  begin
    execute p_sql;
  exception when others then
    v_msg := sqlerrm;
  end;
  if v_msg is null then raise exception 'FAIL: % (no error raised)', p_what; end if;
  raise notice 'ok   % (%)', p_what, v_msg;
end $$;

create function pg_temp.act_as(p_email text) returns void language plpgsql security definer as $$
begin
  perform set_config('request.jwt.claim.sub',
    coalesce((select id::text from auth.users where email = p_email), ''), false);
end $$;

create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$
  select id from auth.users where email = p_email
$$;

create function pg_temp.org(p_slug text) returns uuid language sql security definer as $$
  select id from public.organizations where slug = p_slug
$$;

create function pg_temp.new_user(p_email text, p_name text default null, p_org_slug text default null)
returns uuid language sql security definer as $$
  insert into auth.users (email, raw_user_meta_data)
  values (p_email, jsonb_strip_nulls(jsonb_build_object('full_name', p_name, 'org_slug', p_org_slug)))
  returning id
$$;

grant execute on function pg_temp.check(boolean, text), pg_temp.expect_error(text, text), pg_temp.act_as(text),
  pg_temp.uid(text), pg_temp.org(text) to authenticated;

-- Fixture: staff see only their assigned clients (20261224000000). Files written before that expect a business's
-- staff to see its clients, so every client (existing, and new through the trigger) goes to that business's
-- staff member, staff@a.test first (staff in both alpha and beta). 16_coach_assignment_test.sql disables
-- the trigger and sets up its own assignments. Kept out of `public` so the catalog checks don't see it.
do $$
begin
  if to_regclass('public.client_coaches') is null then return; end if;
  create schema if not exists test_fixture;
  grant usage on schema test_fixture to public;
  create or replace function test_fixture.assign_to_staff() returns trigger
  language plpgsql security definer set search_path = public as $f$
  begin
    if new.role = 'customer' then
      insert into public.client_coaches (org_id, client_id, coach_id)
      select new.org_id, new.user_id, x.user_id from public.org_members x join public.profiles p on p.id = x.user_id
       where x.org_id = new.org_id and x.role = 'staff' order by p.email = 'staff@a.test' desc, p.created_at, x.user_id limit 1
      on conflict (org_id, client_id) do nothing;
    end if;
    return null;
  end $f$;
  drop trigger if exists test_assign_to_staff on public.org_members;
  create trigger test_assign_to_staff after insert or update of role on public.org_members
    for each row execute function test_fixture.assign_to_staff();
  insert into public.client_coaches (org_id, client_id, coach_id)
  select m.org_id, m.user_id, s.user_id from public.org_members m
    cross join lateral (select x.user_id from public.org_members x join public.profiles p on p.id = x.user_id
                         where x.org_id = m.org_id and x.role = 'staff' order by p.email = 'staff@a.test' desc, p.created_at, x.user_id limit 1) s
   where m.role = 'customer'
  on conflict (org_id, client_id) do update set coach_id = excluded.coach_id;
end $$;

set client_min_messages = notice;
