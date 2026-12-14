-- Per-business branding: name, link (slug), time zone, colours and logo, edited by the owner.
--
--  * update_organization (app_definer): RLS lets it update only the current org's row.
--  * org_public(slug): what a public page may show about a business (name, brand, logo), signed in or not.
--  * Logos live in the PUBLIC bucket org-assets as `<org_id>/…`; only that org's owner writes there.
--  * The app lays brand colours over the default palette (src/lib/brand.ts, contrast-checked text colours).

create function public.update_organization(p_name text, p_slug text, p_timezone text, p_brand_primary text,
                                           p_brand_accent text, p_brand_header text, p_logo_path text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := public.current_org();
begin
  if not public.is_owner() then raise exception 'only the owner can change the business'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'enter the business name'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then
    raise exception 'unknown time zone %', p_timezone;
  end if;
  if lower(p_slug) !~ '^[a-z0-9][a-z0-9-]{1,62}$' then
    raise exception 'link: 2 to 63 lowercase letters, digits or dashes';
  end if;
  -- Runs as app_definer, which sees only its own orgs: check slug clashes through a postgres-owned helper.
  if public.slug_taken(p_slug, v_org) then raise exception 'that link is taken'; end if;
  if nullif(p_logo_path, '') is not null and split_part(p_logo_path, '/', 1) <> v_org::text then
    raise exception 'the logo must be in this business''s folder';
  end if;
  update public.organizations
     set name = trim(p_name), slug = lower(p_slug), timezone = p_timezone,
         brand_primary = nullif(p_brand_primary, ''), brand_accent = nullif(p_brand_accent, ''),
         brand_header = nullif(p_brand_header, ''), logo_path = nullif(p_logo_path, '')
   where id = v_org;
  if not found then raise exception 'no current business'; end if;
end $$;

create function public.slug_taken(p_slug text, p_except uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizations where slug = lower(p_slug) and id is distinct from p_except)
$$;

alter function public.update_organization(text, text, text, text, text, text, text) owner to app_definer;

create function public.org_public(p_slug text)
returns table (id uuid, slug text, name text, brand_primary text, brand_accent text, brand_header text, logo_path text)
language sql stable security definer set search_path = public as $$
  select o.id, o.slug, o.name, o.brand_primary, o.brand_accent, o.brand_header, o.logo_path
    from public.organizations o where o.slug = lower(p_slug)
$$;

-- ───────────────────────── Logo storage ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-assets', 'org-assets', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy org_assets_write on storage.objects for insert to authenticated
  with check (bucket_id = 'org-assets' and split_part(name, '/', 1) = public.current_org()::text and public.is_owner());
create policy org_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'org-assets' and split_part(name, '/', 1) = public.current_org()::text and public.is_owner());
create policy org_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'org-assets' and split_part(name, '/', 1) = public.current_org()::text and public.is_owner());

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.slug_taken(text, uuid) from public, anon, authenticated;
grant  execute on function public.slug_taken(text, uuid) to app_definer;
revoke execute on function public.update_organization(text, text, text, text, text, text, text) from public, anon;
grant  execute on function public.update_organization(text, text, text, text, text, text, text) to authenticated;
revoke execute on function public.org_public(text) from public;
grant  execute on function public.org_public(text) to anon, authenticated;
