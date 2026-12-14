-- Tenant tables and (optional) subscription gating.
--
--  * `call make_tenant_table('public.<t>')`: the one call every org-owned table gets. It requires an `org_id` column, defaults
--    it to current_org(), and adds: an index, RLS, the RESTRICTIVE `org_scope` policy (ANDed onto every
--    permissive policy, present and future), the `definer_all` policy for app_definer, `unique (org_id, id)` so
--    children can use composite FKs, and the RESTRICTIVE `org_active_*` write policies.
--    Children reference parents with ONE composite FK `(org_id, parent_id) references parent (org_id, id)`.
--    Never add a second single-column FK to the same parent: PostgREST then sees two relationships and every
--    embed fails with PGRST201 (HTTP 300).
--  * Subscriptions: off by default (platform_settings.subscriptions_enabled). When on, a business whose
--    subscription has lapsed becomes READ-ONLY: org_active() is false and the org_active_* policies refuse
--    inserts, updates and deletes everywhere (direct writes and app_definer RPCs alike). Reads never stop
--    (never hold data hostage). Statuses: comped (free forever), trialing (new orgs, N days), active, and
--    Stripe's lapsed states. Grace: N days after the later of trial end and paid period end.
--    Turn it on in the SQL Editor:  update public.platform_settings set subscriptions_enabled = true where id;

create table public.platform_settings (
  id                     boolean primary key default true check (id),
  subscriptions_enabled  boolean not null default false,
  trial_days             integer not null default 14 check (trial_days between 0 and 365),
  grace_days             integer not null default 7 check (grace_days between 0 and 90)
);
insert into public.platform_settings default values;
alter table public.platform_settings enable row level security;
create policy anyone_read on public.platform_settings for select to authenticated using (true);
create policy definer_read on public.platform_settings for select to app_definer using (true);
revoke insert, update, delete on public.platform_settings from anon, authenticated;

create table public.org_subscriptions (
  org_id                  uuid primary key references public.organizations (id) on delete cascade,
  status                  text not null default 'trialing' check (status in
                            ('comped', 'trialing', 'active', 'past_due', 'canceled', 'incomplete',
                             'incomplete_expired', 'unpaid', 'paused')),
  trial_ends_at           timestamptz,
  current_period_end      timestamptz,
  stripe_customer_id      text unique check (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  stripe_subscription_id  text unique check (stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  updated_at              timestamptz not null default now()
);
alter table public.org_subscriptions enable row level security;
create policy org_scope on public.org_subscriptions as restrictive for all to authenticated
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy member_read on public.org_subscriptions for select to authenticated using (true);
create policy definer_read on public.org_subscriptions for select to app_definer using (true);
revoke insert, update, delete on public.org_subscriptions from anon, authenticated;

create function public.org_subscription_trial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.org_subscriptions (org_id, status, trial_ends_at)
  values (new.id, 'trialing', now() + make_interval(days => (select trial_days from public.platform_settings where id)))
  on conflict (org_id) do nothing;
  return null;
end $$;
create trigger org_subscription_trial after insert on public.organizations
  for each row execute function public.org_subscription_trial();

-- May the caller's current org write? Always true while subscriptions are off. A missing row fails closed.
create function public.org_active() returns boolean
language sql stable security definer set search_path = public as $$
  select case when not (select subscriptions_enabled from public.platform_settings where id) then true
  else coalesce((
    select s.status in ('comped', 'active')
           or greatest(coalesce(s.trial_ends_at, '-infinity'), coalesce(s.current_period_end, '-infinity'))
              + make_interval(days => (select grace_days from public.platform_settings where id)) > now()
      from public.org_subscriptions s
     where s.org_id = public.current_org()), false)
  end
$$;

-- ─────────────── Service-role writers (a billing Edge Function / Stripe webhook) ───────────────

create function public.set_billing_customer(p_org uuid, p_customer text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_current text;
begin
  update public.org_subscriptions set stripe_customer_id = p_customer, updated_at = now()
   where org_id = p_org and stripe_customer_id is null;
  select stripe_customer_id into v_current from public.org_subscriptions where org_id = p_org;
  if v_current is null then raise exception 'no subscription row for organization %', p_org; end if;
  return v_current;  -- a customer set earlier wins
end $$;

-- From customer.subscription.* events. A comped org stays comped (its status is ours, not Stripe's).
create function public.set_org_subscription(p_customer text, p_subscription text, p_status text,
                                            p_trial_end timestamptz, p_period_end timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.org_subscriptions
     set stripe_subscription_id = p_subscription, status = p_status,
         trial_ends_at = coalesce(p_trial_end, trial_ends_at), current_period_end = p_period_end,
         updated_at = now()
   where stripe_customer_id = p_customer and status <> 'comped';
  return found;
end $$;

-- ───────────────────────── make_tenant_table ─────────────────────────

create procedure public.make_tenant_table(p_table regclass)
language plpgsql set search_path = public as $$
declare
  v_name text := (select relname from pg_class where oid = p_table);
begin
  if not exists (select 1 from pg_attribute where attrelid = p_table and attname = 'org_id' and not attisdropped) then
    raise exception '% has no org_id column', p_table;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = p_table and contype = 'f'
                    and confrelid = 'public.organizations'::regclass) then
    raise exception '%.org_id must reference public.organizations (on delete cascade)', p_table;
  end if;
  execute format('alter table %s alter column org_id set default public.current_org()', p_table);
  execute format('alter table %s alter column org_id set not null', p_table);
  execute format('create index if not exists %I on %s (org_id)', v_name || '_org_idx', p_table);
  if exists (select 1 from pg_attribute where attrelid = p_table and attname = 'id' and not attisdropped)
     and not exists (select 1 from pg_constraint c where c.conrelid = p_table and c.contype in ('u', 'p')
                        and c.conkey::int[] @> array[(select attnum from pg_attribute where attrelid = p_table and attname = 'org_id'),
                                                     (select attnum from pg_attribute where attrelid = p_table and attname = 'id')]::int[]
                        and cardinality(c.conkey) = 2) then
    execute format('alter table %s add constraint %I unique (org_id, id)', p_table, v_name || '_org_id_id_key');
  end if;
  execute format('alter table %s enable row level security', p_table);
  -- Direct grant: the API roles' write rights may be revoked later (RPC-only tables); app_definer keeps its own.
  execute format('grant select, insert, update, delete on %s to app_definer', p_table);
  execute format('create policy org_scope on %s as restrictive for all to authenticated
                    using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', p_table);
  execute format('create policy definer_all on %s for all to app_definer using (true) with check (true)', p_table);
  execute format('create policy org_active_insert on %s as restrictive for insert to authenticated
                    with check ((select public.org_active()))', p_table);
  execute format('create policy org_active_update on %s as restrictive for update to authenticated
                    using ((select public.org_active()))', p_table);
  execute format('create policy org_active_delete on %s as restrictive for delete to authenticated
                    using ((select public.org_active()))', p_table);
end $$;

-- ───────────────────────── Grants ─────────────────────────

revoke execute on procedure public.make_tenant_table(regclass) from public, anon, authenticated, app_definer;
revoke execute on function public.org_subscription_trial() from public, anon, authenticated, app_definer;
revoke execute on function public.org_active() from public, anon;
grant  execute on function public.org_active() to authenticated, app_definer, service_role;
revoke execute on function public.set_billing_customer(uuid, text),
  public.set_org_subscription(text, text, text, timestamptz, timestamptz)
  from public, anon, authenticated, app_definer;
grant  execute on function public.set_billing_customer(uuid, text),
  public.set_org_subscription(text, text, text, timestamptz, timestamptz) to service_role;
