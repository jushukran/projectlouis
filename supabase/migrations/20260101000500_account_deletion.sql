-- In-app account deletion (App Store guideline 5.1.1(v), Google Play's account deletion policy).
--
--  * An owner of any business is refused: they must hand the business to another owner (or delete it) first.
--  * No records to keep → the auth user is deleted; the profile, memberships and anything referencing them
--    with ON DELETE CASCADE / SET NULL go with it.
--  * Records the businesses must keep (payroll, invoices …) → anonymise instead: the profile's email becomes a
--    placeholder, the phone is cleared, every membership is deactivated, the auth user is banned and its
--    sessions deleted. Apps decide which by redefining account_has_records() in a later migration.
--  * Postgres-owned (changes auth.users). Reviewed; listed in 02_catalog_test.sql.

-- Override in your app's migrations, e.g. `exists (select 1 from public.time_entries where user_id = p_user)`.
create function public.account_has_records(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select false
$$;

create function public.delete_my_account() returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid         uuid := auth.uid();
  v_placeholder text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if exists (select 1 from public.org_members where user_id = v_uid and role = 'owner' and deactivated_at is null) then
    raise exception 'an owner account can''t be deleted from the app; make someone else the owner first';
  end if;

  if not public.account_has_records(v_uid) then
    delete from auth.users where id = v_uid;
    return 'deleted';
  end if;

  v_placeholder := 'deleted-' || v_uid || '@invalid';
  perform set_config('app.self_delete', 'on', true);
  update public.profiles
     set email = v_placeholder, phone = null, deactivated_at = now()
   where id = v_uid;
  perform set_config('app.self_delete', 'off', true);
  update public.org_members set deactivated_at = coalesce(deactivated_at, now()) where user_id = v_uid;

  -- A far-future ban, not 'infinity': the auth server reads banned_until into a normal timestamp.
  update auth.users
     set email = v_placeholder, phone = null, encrypted_password = '',
         raw_user_meta_data = '{}'::jsonb, banned_until = '2999-12-31'
   where id = v_uid;
  delete from auth.refresh_tokens where user_id = v_uid::text;
  delete from auth.sessions where user_id = v_uid;
  return 'deactivated';
end $$;

revoke execute on function public.account_has_records(uuid) from public, anon, authenticated, app_definer;
revoke execute on function public.delete_my_account() from public, anon;
grant  execute on function public.delete_my_account() to authenticated;
