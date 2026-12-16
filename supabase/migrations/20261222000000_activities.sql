-- Phase 7 (Activity tracking): a client's runs, walks, rides and other sessions, logged by hand or recorded with
-- GPS in the app (foreground, or in the background on a native build). Free: no entitlement is checked.
--
--  * activities: one row per session of one client membership (composite FK to org_members, cascades). RPC only
--    (log_activity, delete_activity); the team reads every client's totals (type, start, duration, distance).
--    The start comes from the device (a recording can be uploaded after it ends) but is validated against server
--    now(): within the last year and not ending in the future. created_at is server now().
--  * activity_routes: the recorded track of a gps activity, an encoded polyline (precision 5). The client reads
--    their own; the team reads it ONLY while the client's activity_settings.share_routes is on (RLS, not the UI).
--  * activity_settings: one row per client membership, the route-sharing switch (off by default; no row = off).
--  * challenges get a 'distance' metric: metres from activities started (business timezone) within the dates.

create table public.activities (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  user_id      uuid not null,
  type         text not null check (type in ('run', 'walk', 'hike', 'ride', 'swim', 'yoga', 'strength', 'other')),
  source       text not null check (source in ('manual', 'gps')),
  started_at   timestamptz not null,
  duration_s   integer not null check (duration_s between 1 and 86400),
  distance_m   integer check (distance_m between 0 and 1000000),
  note         text check (length(note) <= 300),
  created_at   timestamptz not null default now(),
  check (distance_m is null or distance_m <= duration_s * 50),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.activities');
create index activities_user_idx on public.activities (org_id, user_id, started_at desc);

create table public.activity_routes (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  activity_id  uuid not null,
  polyline     text not null check (length(polyline) between 2 and 200000 and polyline ~ '^[?-~]+$'),
  unique (org_id, activity_id),
  foreign key (org_id, activity_id) references public.activities (org_id, id) on delete cascade
);
call public.make_tenant_table('public.activity_routes');

create table public.activity_settings (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  user_id       uuid not null,
  share_routes  boolean not null default false,
  updated_at    timestamptz not null default now(),
  unique (org_id, user_id),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.activity_settings');

-- ───────────────────────── Policies ─────────────────────────

create policy self_read on public.activities for select to authenticated using (user_id = auth.uid());
create policy team_read on public.activities for select to authenticated using (public.is_team());
create policy self_read on public.activity_settings for select to authenticated using (user_id = auth.uid());
create policy team_read on public.activity_settings for select to authenticated using (public.is_team());
create policy self_read on public.activity_routes for select to authenticated
  using (exists (select 1 from public.activities a
                  where a.org_id = activity_routes.org_id and a.id = activity_routes.activity_id and a.user_id = auth.uid()));
create policy team_read on public.activity_routes for select to authenticated
  using (public.is_team()
         and exists (select 1 from public.activities a
                       join public.activity_settings s on s.org_id = a.org_id and s.user_id = a.user_id
                      where a.org_id = activity_routes.org_id and a.id = activity_routes.activity_id and s.share_routes));
revoke insert, update, delete on public.activities, public.activity_routes, public.activity_settings
  from anon, authenticated;

-- ───────────────────────── RPCs ─────────────────────────

-- The client logs one activity (manual, or a finished GPS recording with its route). Refusals: not_client,
-- invalid (+ field: type, source, started_at, duration, distance, note, route).
create function public.log_activity(p_type text, p_source text, p_started_at timestamptz, p_duration_s integer,
                                    p_distance_m integer, p_note text, p_route text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id    uuid;
  v_field text;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  v_field := case when p_type is null or p_type not in ('run', 'walk', 'hike', 'ride', 'swim', 'yoga', 'strength', 'other') then 'type'
                  when p_source is null or p_source not in ('manual', 'gps') then 'source'
                  when p_duration_s is null or p_duration_s not between 1 and 86400 then 'duration'
                  when p_started_at is null or p_started_at < now() - interval '1 year'
                       or p_started_at + make_interval(secs => p_duration_s) > now() + interval '5 minutes' then 'started_at'
                  when p_distance_m is not null and (p_distance_m not between 0 and 1000000
                                                     or p_distance_m > p_duration_s * 50) then 'distance'
                  when length(p_note) > 300 then 'note'
                  when p_route is not null and (p_source <> 'gps' or length(p_route) not between 2 and 200000
                                                or p_route !~ '^[?-~]+$') then 'route'
             end;
  if v_field is not null then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', v_field);
  end if;
  insert into public.activities (org_id, user_id, type, source, started_at, duration_s, distance_m, note)
  values (public.current_org(), auth.uid(), p_type, p_source, p_started_at, p_duration_s, p_distance_m,
          nullif(trim(p_note), ''))
  returning id into v_id;
  if p_route is not null then
    insert into public.activity_routes (org_id, activity_id, polyline) values (public.current_org(), v_id, p_route);
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
alter function public.log_activity(text, text, timestamptz, integer, integer, text, text) owner to app_definer;

-- The client deletes one of their own activities (its route goes with it). Refusals: not_client, not_found.
create function public.delete_activity(p_activity uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  delete from public.activities where id = p_activity and org_id = public.current_org() and user_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;
alter function public.delete_activity(uuid) owner to app_definer;

-- The client shows (or hides) their recorded routes to the team. Refusals: not_client.
create function public.set_activity_sharing(p_share_routes boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  insert into public.activity_settings as s (org_id, user_id, share_routes)
  values (public.current_org(), auth.uid(), coalesce(p_share_routes, false))
  on conflict (org_id, user_id) do update set share_routes = excluded.share_routes, updated_at = now()
  where s.org_id = excluded.org_id and s.user_id = excluded.user_id;
  return jsonb_build_object('ok', true);
end $$;
alter function public.set_activity_sharing(boolean) owner to app_definer;

-- ───────────────────────── Challenges: distance ─────────────────────────

alter table public.challenges drop constraint challenges_metric_check;
alter table public.challenges add constraint challenges_metric_check
  check (metric in ('workouts', 'check_ins', 'habit', 'distance'));

-- As in 20261220000000_challenges, plus distance (metres).
create or replace function public.challenge_leaderboard(p_challenge uuid)
returns table (rank integer, user_id uuid, name text, score integer, is_me boolean)
language sql stable security definer set search_path = public as $$
  with c as (
    select ch.*, coalesce(o.timezone, 'UTC') as tz from public.challenges ch
      join public.organizations o on o.id = ch.org_id
     where ch.id = p_challenge and ch.org_id = public.current_org()
       and (public.is_team() or (public.my_role() = 'customer' and public.challenge_open_to_me(ch.id)))
  ), s as (
    select p.user_id, pr.full_name, pr.email, coalesce(lp.hide_name, false) as hidden,
           case c.metric
             when 'workouts' then (select count(*) from public.workout_sessions w
                                    where w.org_id = c.org_id and w.user_id = p.user_id and w.completed_at is not null
                                      and (w.completed_at at time zone c.tz)::date between c.starts_on and c.ends_on)
             when 'check_ins' then (select count(*) from public.check_ins k
                                     where k.org_id = c.org_id and k.user_id = p.user_id
                                       and (k.submitted_at at time zone c.tz)::date between c.starts_on and c.ends_on)
             when 'distance' then (select coalesce(sum(a.distance_m), 0) from public.activities a
                                    where a.org_id = c.org_id and a.user_id = p.user_id
                                      and (a.started_at at time zone c.tz)::date between c.starts_on and c.ends_on)
             else (select count(*) from public.challenge_ticks t
                    where t.org_id = c.org_id and t.challenge_id = c.id and t.user_id = p.user_id)
           end::integer as score
      from c
      join public.challenge_participants p on p.org_id = c.org_id and p.challenge_id = c.id
      join public.profiles pr on pr.id = p.user_id
      left join public.leaderboard_privacy lp on lp.org_id = c.org_id and lp.user_id = p.user_id
  )
  select (rank() over (order by s.score desc))::integer,
         case when public.is_team() then s.user_id end,
         case when public.is_team() then coalesce(nullif(trim(s.full_name), ''), s.email)
              when s.hidden and s.user_id <> auth.uid() then 'A member'
              else coalesce(nullif(split_part(trim(coalesce(s.full_name, '')), ' ', 1), ''), 'A member') end,
         s.score,
         s.user_id = auth.uid()
    from s
   order by s.score desc, s.full_name
$$;
alter function public.challenge_leaderboard(uuid) owner to app_definer;

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.log_activity(text, text, timestamptz, integer, integer, text, text),
  public.delete_activity(uuid), public.set_activity_sharing(boolean) from public, anon;
grant  execute on function public.log_activity(text, text, timestamptz, integer, integer, text, text),
  public.delete_activity(uuid), public.set_activity_sharing(boolean) to authenticated;
