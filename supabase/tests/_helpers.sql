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

set client_min_messages = notice;
