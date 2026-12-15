-- Open sign-up: a business can let anyone who signs up through its link (or joins it) become a client
-- straight away, instead of waiting as pending. For a standalone app with a free tier. Off by default, so the
-- starter rule holds everywhere else: roles are never self-selected; only the owner opens the door, and the
-- door gives `customer` only (staff and owner still need an invite / the owner).

alter table public.organizations add column open_signup boolean not null default false;

create function public.set_open_signup(p_open boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'owner_only');
  end if;
  update public.organizations set open_signup = coalesce(p_open, false) where id = public.current_org();
  return jsonb_build_object('ok', true);
end $$;
alter function public.set_open_signup(boolean) owner to app_definer;
revoke execute on function public.set_open_signup(boolean) from public, anon;
grant  execute on function public.set_open_signup(boolean) to authenticated;

-- The role a public link gives in p_org: customer when the business has open sign-up, else pending.
create function public.link_role(p_org uuid) returns public.member_role
language sql stable security definer set search_path = public as $$
  select case when o.open_signup then 'customer'::public.member_role else 'pending'::public.member_role end
    from public.organizations o where o.id = p_org
$$;
revoke execute on function public.link_role(uuid) from public, anon, authenticated, app_definer;

create or replace function public.join_org(p_slug text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select id into v_org from public.organizations where slug = lower(p_slug);
  if v_org is null then raise exception 'no business has that link'; end if;
  if exists (select 1 from public.org_members where org_id = v_org and user_id = auth.uid()
                and (role <> 'pending' or public.link_role(v_org) = 'pending')) then
    update public.profiles set active_org_id = v_org where id = auth.uid();
  else
    -- New, or pending at a business that has since opened sign-up.
    perform public.join_member(auth.uid(), v_org, public.link_role(v_org));
  end if;
  return v_org;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_invite public.org_invites;
  v_org uuid;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''));

  select * into v_invite from public.org_invites
   where lower(email) = lower(new.email) and accepted_at is null and expires_at > now()
   order by created_at desc limit 1;
  if v_invite.id is not null then
    perform public.join_member(new.id, v_invite.org_id, v_invite.role);
    update public.org_invites set accepted_at = now() where id = v_invite.id;
    return new;
  end if;

  select id into v_org from public.organizations where slug = lower(new.raw_user_meta_data ->> 'org_slug');
  if v_org is not null then
    perform public.join_member(new.id, v_org, public.link_role(v_org));
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
