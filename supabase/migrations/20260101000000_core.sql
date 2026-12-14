-- Core identity and tenancy: profiles, organizations, memberships, and the helpers every policy uses.
--
--  * profiles: one row per auth user (personal data only: name, phone). Roles are NOT on the profile.
--  * organizations: a business (tenant). org_members(org_id, user_id, role) is the only source of a role.
--  * current_org(): profiles.active_org_id, returned ONLY while the caller is still a member of it; null matches
--    no rows. my_role() / is_owner() mean "in my current org". Changed only through switch_org().
--  * Roles are never self-selected: owner = whoever calls create_organization; staff/customer = an accepted
--    invite (or a booking-link signup, as pending). guard_profile is an ALLOWLIST of columns a user may change.
--  * Every policy is `to authenticated`: anon queries would otherwise call helpers anon can't execute and error.

create extension if not exists pgcrypto;

-- ───────────────────────── Identity ─────────────────────────

create type public.member_role as enum ('owner', 'staff', 'customer', 'pending');

create table public.organizations (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name           text not null check (length(trim(name)) >= 2),
  timezone       text not null default 'UTC',
  brand_primary  text check (brand_primary ~ '^#[0-9A-Fa-f]{6}$'),
  brand_accent   text check (brand_accent  ~ '^#[0-9A-Fa-f]{6}$'),
  brand_header   text check (brand_header  ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path      text,
  created_by     uuid,
  created_at     timestamptz not null default now()
);

create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  email          text not null,
  full_name      text,
  phone          text,
  active_org_id  uuid references public.organizations (id) on delete set null,
  deactivated_at timestamptz,
  created_at     timestamptz not null default now()
);

alter table public.organizations
  add constraint organizations_created_by_fkey foreign key (created_by) references public.profiles (id) on delete set null;

create table public.org_members (
  org_id          uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  role            public.member_role not null default 'pending',
  deactivated_at  timestamptz,
  created_at      timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user_idx on public.org_members (user_id);

-- ───────────────────────── Helpers ─────────────────────────
-- security definer so policies can read memberships without recursing into org_members' own RLS.

create function public.current_org() returns uuid
language sql stable security definer set search_path = public as $$
  select p.active_org_id
    from public.profiles p
    join public.org_members m on m.org_id = p.active_org_id and m.user_id = p.id
   where p.id = auth.uid() and m.deactivated_at is null
$$;

create function public.is_org_member(p_org uuid, p_role public.member_role default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.org_members
                  where org_id = p_org and user_id = auth.uid() and deactivated_at is null
                    and (p_role is null or role = p_role))
$$;

create function public.my_role() returns public.member_role
language sql stable security definer set search_path = public as $$
  select m.role from public.org_members m where m.user_id = auth.uid() and m.org_id = public.current_org()
$$;

create function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'owner', false)
$$;

-- Owner or staff of the current org (the people who run the business, as opposed to its customers).
create function public.is_team() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('owner', 'staff'), false)
$$;

create function public.switch_org(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then raise exception 'not a member of that organization'; end if;
  update public.profiles set active_org_id = p_org where id = auth.uid();
end $$;

-- ───────────────────────── Guards ─────────────────────────

-- ALLOWLIST: a user may change only these columns of their own profile. Deny-lists leak (a new column is
-- writable by default); here a new column is owner/definer-only until it is added below on purpose.
-- delete_my_account sets app.self_delete for its own transaction; API clients can't set GUCs.
create function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.self_delete', true), '') = 'on' then
    return new;
  end if;
  if (to_jsonb(new) - 'full_name' - 'phone' - 'active_org_id')
     is distinct from (to_jsonb(old) - 'full_name' - 'phone' - 'active_org_id') then
    raise exception 'you can only change your name and phone';
  end if;
  if new.active_org_id is distinct from old.active_org_id and new.active_org_id is not null
     and not exists (select 1 from public.org_members where org_id = new.active_org_id and user_id = new.id) then
    raise exception 'not a member of that organization';
  end if;
  return new;
end $$;

create trigger guard_profile before update on public.profiles
  for each row when (auth.uid() is not null) execute function public.guard_profile();

-- Memberships change only through security-definer RPCs (invites, set_member_role, remove_member). This
-- guard backs them up: an org must always keep at least one active owner.
create function public.guard_last_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := coalesce(new.org_id, old.org_id);
begin
  if (tg_op = 'DELETE' or new.role <> 'owner' or new.deactivated_at is not null)
     and old.role = 'owner'
     and exists (select 1 from public.organizations where id = v_org)
     and not exists (select 1 from public.org_members
                      where org_id = v_org and role = 'owner' and deactivated_at is null and user_id <> old.user_id) then
    raise exception 'a business needs at least one owner';
  end if;
  return coalesce(new, old);
end $$;

create trigger guard_last_owner after update or delete on public.org_members
  for each row execute function public.guard_last_owner();

-- ───────────────────────── Signup ─────────────────────────
-- Creates the profile only. Joining an org happens in later migrations (invites, booking links).

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── RLS ─────────────────────────

alter table public.profiles      enable row level security;
alter table public.organizations enable row level security;
alter table public.org_members   enable row level security;

create policy self_read on public.profiles for select to authenticated using (id = auth.uid());
create policy self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- The team reads the profiles of their current org's members (names on lists, the Team tab).
create policy team_read on public.profiles for select to authenticated
  using (public.is_team() and exists (select 1 from public.org_members m
                                       where m.user_id = profiles.id and m.org_id = public.current_org()));

create policy member_read on public.organizations for select to authenticated using (public.is_org_member(id));

create policy self_read on public.org_members for select to authenticated using (user_id = auth.uid());
create policy team_read on public.org_members for select to authenticated
  using (org_id = public.current_org() and public.is_team());

-- The current org's people with their membership. security_invoker: the caller's RLS decides who appears.
create view public.org_people with (security_invoker = true) as
select p.id, p.email, p.full_name, p.phone, m.role, m.deactivated_at, m.created_at
  from public.org_members m
  join public.profiles p on p.id = m.user_id
 where m.org_id = public.current_org();

-- ───────────────────────── Grants ─────────────────────────
-- Postgres grants EXECUTE to PUBLIC by default: revoke it, then grant exactly what the API may call.

revoke execute on function public.guard_profile(), public.guard_last_owner(), public.handle_new_user()
  from public, anon, authenticated;
revoke execute on function public.current_org(), public.is_org_member(uuid, public.member_role), public.my_role(),
  public.is_owner(), public.is_team(), public.switch_org(uuid) from public, anon;
grant  execute on function public.current_org(), public.is_org_member(uuid, public.member_role), public.my_role(),
  public.is_owner(), public.is_team(), public.switch_org(uuid) to authenticated;
revoke all on public.org_people from anon;
grant  select on public.org_people to authenticated;
-- Members are written only by definer code; the API may read (RLS filters).
revoke insert, update, delete on public.org_members, public.organizations from anon, authenticated;
