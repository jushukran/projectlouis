-- EXAMPLE feature table: copy this shape for every org-owned table, then rename or delete `items`.
--
--  * org_id + call make_tenant_table: org isolation, definer access and subscription gating in one call.
--  * Permissive policies say WHO in the org may do WHAT; org_scope (restrictive) already pins the org.
--    The team (owner + staff) reads everything; customers read only items addressed to them.
--  * Direct writes for simple cases (the owner edits freely). Writes that need field limits, atomicity or a
--    server timestamp go through a security-definer RPC owned by app_definer (set_item_status below).
--  * Server now() stamps times; never trust the device clock.

create type public.item_status as enum ('open', 'done', 'archived');

create table public.items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  title        text not null check (length(trim(title)) between 1 and 200),
  body         text,
  status       public.item_status not null default 'open',
  customer_id  uuid,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  done_at      timestamptz,
  -- References stay inside one org: only a member of the item's org can be its customer / author.
  foreign key (org_id, customer_id) references public.org_members (org_id, user_id) on delete set null (customer_id),
  foreign key (org_id, created_by)  references public.org_members (org_id, user_id) on delete set null (created_by)
);
call public.make_tenant_table('public.items');

create policy team_read on public.items for select to authenticated using (public.is_team());
create policy customer_read on public.items for select to authenticated
  using (public.my_role() = 'customer' and customer_id = auth.uid());
create policy owner_write on public.items for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
create policy staff_insert on public.items for insert to authenticated
  with check (public.my_role() = 'staff' and created_by = auth.uid());

-- Staff (and the owner) may move an item between open and done; nothing else about it.
create function public.set_item_status(p_item uuid, p_status public.item_status) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  if p_status = 'archived' and not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'owner_only');
  end if;
  update public.items
     set status = p_status, done_at = case when p_status = 'done' then now() end
   where id = p_item;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;
alter function public.set_item_status(uuid, public.item_status) owner to app_definer;

revoke execute on function public.set_item_status(uuid, public.item_status) from public, anon;
grant  execute on function public.set_item_status(uuid, public.item_status) to authenticated;
