-- Coach assignment + Insights.
--  * client_coaches: at most one coach (owner or staff) per client membership, set only by the owner through
--    assign_coach(). A table, not an org_members column: org_members is shared identity (its writers, guards and
--    policies are about roles), both FKs cascade (a departing coach or client drops the row), and it leaves room
--    for several coaches per client later.
--  * Scoping: the owner sees every client; staff see only the clients assigned to them; unassigned clients are the
--    owner's only. Client-data policies change from is_team() to
--      ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]))
--    (both initplans: evaluated once per statement, not per row). RPCs use sees_client(p_user).
--    Shared business content (exercises, programs, workouts, guidance, resources, classes, challenges) stays is_team().
--    org_members' team_read hides unassigned customers from staff, which also hides their profiles (profiles'
--    team_read and client_flags() go through org_members' RLS).
--  * team_insights(p_days): one app_definer RPC. app_definer reads the whole business (definer_all), so it scopes
--    explicitly with the same sees_client() rule. Class fill counts stay business-wide (booked_count already
--    shows them to everyone).

create table public.client_coaches (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  client_id    uuid not null,
  coach_id     uuid not null,
  assigned_by  uuid,
  created_at   timestamptz not null default now(),
  unique (org_id, client_id),
  constraint client_coaches_client_fk foreign key (org_id, client_id)
    references public.org_members (org_id, user_id) on delete cascade,
  constraint client_coaches_coach_fk foreign key (org_id, coach_id)
    references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.client_coaches');
create index client_coaches_coach_idx on public.client_coaches (org_id, coach_id);

-- ───────────────────────── Helpers ─────────────────────────

-- Clients assigned to the caller in the current business ('{}' unless the caller is owner or staff).
create function public.my_client_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(c.client_id), '{}') from public.client_coaches c
   where public.is_team() and c.org_id = public.current_org() and c.coach_id = auth.uid()
$$;
alter function public.my_client_ids() owner to app_definer;

-- May the caller see this client's data? Owner: any; staff: their assigned clients.
create function public.sees_client(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() or p_user = any (public.my_client_ids())
$$;
alter function public.sees_client(uuid) owner to app_definer;

-- ───────────────────────── Policies ─────────────────────────

create policy owner_read on public.client_coaches for select to authenticated using (public.is_owner());
create policy coach_read on public.client_coaches for select to authenticated
  using (coach_id = auth.uid() and public.is_team());
create policy self_read on public.client_coaches for select to authenticated using (client_id = auth.uid());
revoke insert, update, delete on public.client_coaches from anon, authenticated;

-- Identity: staff see the team, pending members and their own clients.
alter policy team_read on public.org_members
  using (org_id = public.current_org() and public.is_team()
         and (role <> 'customer' or (select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[])));

alter policy team_read on public.client_profiles
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));

alter policy team_read on public.program_assignments
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.workout_sessions
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
-- Through workout_sessions' own RLS.
alter policy team_read on public.set_logs
  using (public.is_team() and exists (select 1 from public.workout_sessions s
                                       where s.org_id = set_logs.org_id and s.id = set_logs.session_id));

alter policy team_read on public.cycle_settings
  using (share_with_team and ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[])));
alter policy team_read on public.cycle_days
  using (((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]))
         and exists (select 1 from public.cycle_settings s
                      where s.org_id = cycle_days.org_id and s.user_id = cycle_days.user_id and s.share_with_team));

alter policy team_all on public.goals
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]))
  with check (((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]))
              and exists (select 1 from public.org_members m
                           where m.org_id = goals.org_id and m.user_id = goals.user_id and m.role = 'customer'));
alter policy team_read on public.body_metrics
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.progress_photos
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.check_ins
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.messages
  using ((select public.is_owner()) or client_id = any ((select public.my_client_ids())::uuid[]));

alter policy team_read on public.class_bookings
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_all on public.resource_shares
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]))
  with check ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));

alter policy team_all on public.challenge_shares
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]))
  with check ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.challenge_participants
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.challenge_ticks
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.leaderboard_privacy
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));

alter policy team_read on public.client_entitlements
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));

alter policy team_read on public.activities
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
alter policy team_read on public.activity_settings
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
-- Through activities' own RLS.
alter policy team_read on public.activity_routes
  using (public.is_team()
         and exists (select 1 from public.activities a
                       join public.activity_settings s on s.org_id = a.org_id and s.user_id = a.user_id
                      where a.org_id = activity_routes.org_id and a.id = activity_routes.activity_id and s.share_routes));
alter policy team_read on public.health_days
  using (((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]))
         and not exists (select 1 from public.activity_settings s
                          where s.org_id = health_days.org_id and s.user_id = health_days.user_id
                            and not s.share_health));

-- ───────────────────────── RPCs ─────────────────────────

-- The owner assigns a client to a coach (owner or staff of the business), or unassigns with p_coach null.
-- Refusals: not_owner, not_client, not_coach.
create function public.assign_coach(p_client uuid, p_coach uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if not exists (select 1 from public.org_members
                  where org_id = public.current_org() and user_id = p_client and role = 'customer') then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if p_coach is null then
    delete from public.client_coaches where org_id = public.current_org() and client_id = p_client;
    return jsonb_build_object('ok', true);
  end if;
  if not exists (select 1 from public.org_members
                  where org_id = public.current_org() and user_id = p_coach and role in ('owner', 'staff')
                    and deactivated_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'not_coach');
  end if;
  insert into public.client_coaches (org_id, client_id, coach_id, assigned_by)
  values (public.current_org(), p_client, p_coach, auth.uid())
  on conflict (org_id, client_id) do update
    set coach_id = excluded.coach_id, assigned_by = excluded.assigned_by, created_at = now();
  return jsonb_build_object('ok', true);
end $$;
alter function public.assign_coach(uuid, uuid) owner to app_definer;

-- As in 20261215000000_programs, with the client scoped to the caller.
create or replace function public.assign_program(p_client uuid, p_program uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_archived boolean;
  v_current  uuid;
  v_id       uuid;
begin
  if not public.is_team() then
    return jsonb_build_object('ok', false, 'reason', 'not_team');
  end if;
  if not exists (select 1 from public.org_members
                  where org_id = public.current_org() and user_id = p_client and role = 'customer')
     or not public.sees_client(p_client) then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if p_program is not null then
    select archived into v_archived from public.programs where id = p_program;
    if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
    if v_archived then return jsonb_build_object('ok', false, 'reason', 'archived'); end if;
  end if;

  select id, program_id into v_id, v_current from public.program_assignments
   where org_id = public.current_org() and user_id = p_client and ended_at is null;
  if v_current is not distinct from p_program then
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;
  update public.program_assignments set ended_at = now()
   where org_id = public.current_org() and user_id = p_client and ended_at is null;
  if p_program is null then
    return jsonb_build_object('ok', true);
  end if;
  insert into public.program_assignments (program_id, user_id) values (p_program, p_client) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- As in 20261219000000_monitoring, with the check-in's client scoped to the caller.
create or replace function public.reply_check_in(p_check_in uuid, p_reply text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then
    return jsonb_build_object('ok', false, 'reason', 'not_team');
  end if;
  if p_reply is null or length(trim(p_reply)) not between 1 and 1000 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  update public.check_ins set coach_reply = trim(p_reply), replied_by = auth.uid(), replied_at = now()
   where id = p_check_in and org_id = public.current_org() and public.sees_client(user_id);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- As in 20261221000000_freemium, with the team's client scoped to the caller.
create or replace function public.send_message(p_client uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_client uuid;
  v_id     uuid;
begin
  if public.my_role() = 'customer' then
    if p_client is not null and p_client <> auth.uid() then
      return jsonb_build_object('ok', false, 'reason', 'not_allowed');
    end if;
    if not public.has_entitlement('coaching') then
      return jsonb_build_object('ok', false, 'reason', 'premium_required');
    end if;
    v_client := auth.uid();
  elsif public.is_team() then
    select m.user_id into v_client from public.org_members m
     where m.org_id = public.current_org() and m.user_id = p_client and m.role = 'customer'
       and public.sees_client(m.user_id);
    if v_client is null then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
  else
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  if p_body is null or length(trim(p_body)) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  insert into public.messages (org_id, client_id, sender_id, body)
  values (public.current_org(), v_client, auth.uid(), trim(p_body))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- As in 20261222000000_activities; staff get ids and full names only for their own clients, the rest as clients
-- see them.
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
           public.is_team() and public.sees_client(p.user_id) as seen,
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
         case when s.seen then s.user_id end,
         case when s.seen then coalesce(nullif(trim(s.full_name), ''), s.email)
              when s.hidden and s.user_id <> auth.uid() then 'A member'
              else coalesce(nullif(split_part(trim(coalesce(s.full_name, '')), ' ', 1), ''), 'A member') end,
         s.score,
         s.user_id = auth.uid()
    from s
   order by s.score desc, s.full_name
$$;

-- ───────────────────────── Insights ─────────────────────────

create index workout_sessions_done_idx on public.workout_sessions (org_id, user_id, completed_at)
  where completed_at is not null;
create index check_ins_submitted_idx on public.check_ins (org_id, user_id, submitted_at);
create index cycle_days_updated_idx on public.cycle_days (org_id, user_id, updated_at);
create index challenge_ticks_user_idx on public.challenge_ticks (org_id, user_id, created_at);
create index program_assignments_user_idx on public.program_assignments (org_id, user_id, started_at desc);
create index class_bookings_class_idx on public.class_bookings (org_id, class_id);

-- Team analytics over the last p_days (7, 30 or 90) local days, for the clients the caller sees (owner: all;
-- staff: assigned). Weeks are Mondays in the business's timezone. Refusals: not_team, invalid.
--   clients[]: per client (last_active = latest workout, check-in, activity, metrics, cycle log or challenge tick;
--     at_risk = nothing for 7+ days, counted from joining when nothing ever), weeks[]: {week_start, assigned
--     (workouts in the program active at the week's end), completed}.
--   coaches[] (owner only): per coach plus unassigned (coach_id null).
create function public.team_insights(p_days integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_org   uuid := public.current_org();
  v_tz    text;
  v_today date;
  v_since date;
  v_from  timestamptz;
  v_week  date;
  v_month timestamptz;
  v_all   boolean := public.is_owner();
  v_mine  uuid[]  := public.my_client_ids();
  v_out   jsonb;
begin
  if not public.is_team() then
    return jsonb_build_object('ok', false, 'reason', 'not_team');
  end if;
  if p_days is null or p_days not in (7, 30, 90) then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  v_tz    := coalesce((select timezone from public.organizations where id = v_org), 'UTC');
  v_today := public.org_today();
  v_since := v_today - (p_days - 1);
  v_from  := v_since::timestamp at time zone v_tz;
  v_week  := v_today - (extract(isodow from v_today)::integer - 1);
  v_month := date_trunc('month', v_today)::timestamp at time zone v_tz;

  with scope as (
    select m.user_id, m.created_at as joined_at, coalesce(nullif(trim(p.full_name), ''), p.email) as name,
           cc.coach_id
      from public.org_members m
      join public.profiles p on p.id = m.user_id
      left join public.client_coaches cc on cc.org_id = m.org_id and cc.client_id = m.user_id
     where m.org_id = v_org and m.role = 'customer' and m.deactivated_at is null
       and (v_all or m.user_id = any (v_mine))   -- = sees_client(), evaluated once
  ), weeks as (
    select g::date as week_start
      from generate_series(v_since - (extract(isodow from v_since)::integer - 1), v_week, interval '7 days') g
  ), done_w as (
    select w.user_id,
           (w.completed_at at time zone v_tz)::date
             - (extract(isodow from (w.completed_at at time zone v_tz))::integer - 1) as week_start,
           count(*)::integer as completed
      from public.workout_sessions w
     where w.org_id = v_org and w.completed_at is not null
       and w.completed_at >= ((select min(week_start) from weeks)::timestamp at time zone v_tz)
     group by 1, 2
  ), cw as (
    select s.user_id, wk.week_start, coalesce(d.completed, 0) as completed,
           coalesce((select count(*)::integer from public.workouts wo
                      where wo.org_id = v_org
                        and wo.program_id = (select a.program_id from public.program_assignments a
                                              where a.org_id = v_org and a.user_id = s.user_id
                                                and a.started_at < ((wk.week_start + 7)::timestamp at time zone v_tz)
                                                and (a.ended_at is null
                                                     or a.ended_at >= ((wk.week_start + 7)::timestamp at time zone v_tz))
                                              order by a.started_at desc limit 1)), 0) as assigned
      from scope s
     cross join weeks wk
      left join done_w d on d.user_id = s.user_id and d.week_start = wk.week_start
  ), cwa as (
    select user_id,
           jsonb_agg(jsonb_build_object('week_start', week_start, 'assigned', assigned, 'completed', completed)
                     order by week_start) as weeks,
           sum(least(completed, assigned))::integer as done, sum(assigned)::integer as planned
      from cw group by user_id
  ), per as (
    select s.*, cwa.weeks, cwa.done, cwa.planned,
           exists (select 1 from public.client_profiles cp
                    where cp.org_id = v_org and cp.user_id = s.user_id and cp.submitted_at is not null) as onboarded,
           exists (select 1 from public.client_entitlements e
                    where e.org_id = v_org and e.user_id = s.user_id
                      and (e.expires_at is null or e.expires_at > now())) as premium,
           greatest(
             (select max(w.completed_at) from public.workout_sessions w
               where w.org_id = v_org and w.user_id = s.user_id and w.completed_at is not null),
             (select max(k.submitted_at) from public.check_ins k where k.org_id = v_org and k.user_id = s.user_id),
             (select max(a.started_at) from public.activities a where a.org_id = v_org and a.user_id = s.user_id),
             (select max(b.updated_at) from public.body_metrics b where b.org_id = v_org and b.user_id = s.user_id),
             (select max(d.updated_at) from public.cycle_days d where d.org_id = v_org and d.user_id = s.user_id),
             (select max(t.created_at) from public.challenge_ticks t where t.org_id = v_org and t.user_id = s.user_id)
           ) as last_active,
           (select count(*)::integer from (
              select k.week_start, row_number() over (order by k.week_start desc) as rn,
                     max(k.week_start) over () as mx
                from public.check_ins k where k.org_id = v_org and k.user_id = s.user_id) x
             where x.mx >= v_week - 7 and x.week_start = x.mx - ((x.rn - 1) * 7)::integer) as streak,
           exists (select 1 from public.challenge_participants cp
                     join public.challenges ch on ch.org_id = cp.org_id and ch.id = cp.challenge_id
                    where cp.org_id = v_org and cp.user_id = s.user_id
                      and ch.starts_on <= v_today and ch.ends_on >= v_since) as in_challenge
      from scope s
      join cwa on cwa.user_id = s.user_id
  ), cl as (
    select per.*, coalesce(last_active, joined_at) < now() - interval '7 days' as at_risk,
           coalesce(last_active >= v_from, false) as active
      from per
  ), cls as (
    select count(*)::integer as classes, coalesce(sum(c.capacity), 0)::integer as capacity,
           coalesce(sum(least(c.capacity, (select count(*) from public.class_bookings b
                                             where b.org_id = c.org_id and b.class_id = c.id))), 0)::integer as booked
      from public.classes c
     where c.org_id = v_org and c.canceled_at is null and c.starts_at >= v_from and c.starts_at < now()
  )
  select jsonb_build_object(
    'ok', true, 'days', p_days, 'since', v_since, 'today', v_today, 'paywall',
    coalesce((select paywall from public.organizations where id = v_org), false),
    'totals', jsonb_build_object(
      'clients', (select count(*) from cl),
      'active', (select count(*) from cl where active),
      'new_this_month', (select count(*) from cl where joined_at >= v_month),
      'onboarded', (select count(*) from cl where onboarded),
      'at_risk', (select count(*) from cl where at_risk),
      'premium', (select count(*) from cl where premium),
      'in_challenge', (select count(*) from cl where in_challenge),
      'with_streak', (select count(*) from cl where streak > 0),
      'workouts_done', (select coalesce(sum(done), 0) from cl),
      'workouts_planned', (select coalesce(sum(planned), 0) from cl),
      'challenges', (select count(*) from public.challenges ch where ch.org_id = v_org and ch.audience <> 'draft'
                        and ch.starts_on <= v_today and ch.ends_on >= v_since)),
    'classes', (select to_jsonb(cls) from cls),
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object('week_start', x.week_start, 'assigned', x.assigned,
                                                       'completed', x.completed) order by x.week_start), '[]')
                from (select wk.week_start, coalesce(sum(cw.assigned), 0)::integer as assigned,
                             coalesce(sum(least(cw.completed, cw.assigned)), 0)::integer as completed
                        from weeks wk left join cw on cw.week_start = wk.week_start group by wk.week_start) x),
    'clients', (select coalesce(jsonb_agg(jsonb_build_object(
                  'user_id', user_id, 'name', name, 'coach_id', coach_id, 'joined_at', joined_at,
                  'onboarded', onboarded, 'premium', premium, 'last_active', last_active, 'at_risk', at_risk,
                  'active', active, 'streak', streak, 'in_challenge', in_challenge,
                  'done', done, 'planned', planned, 'weeks', weeks) order by at_risk desc, last_active nulls first),
                  '[]') from cl),
    'coaches', case when v_all then (
      select coalesce(jsonb_agg(x order by x->>'name'), '[]') from (
        select jsonb_build_object(
                 'coach_id', t.user_id, 'name', coalesce(nullif(trim(p.full_name), ''), p.email), 'role', t.role,
                 'clients', count(cl.user_id), 'active', count(*) filter (where cl.active),
                 'at_risk', count(*) filter (where cl.at_risk),
                 'done', coalesce(sum(cl.done), 0), 'planned', coalesce(sum(cl.planned), 0)) as x
          from public.org_members t
          join public.profiles p on p.id = t.user_id
          left join cl on cl.coach_id = t.user_id
         where t.org_id = v_org and t.role in ('owner', 'staff') and t.deactivated_at is null
         group by t.user_id, t.role, p.full_name, p.email
        union all
        select jsonb_build_object(
                 'coach_id', null, 'name', 'Unassigned', 'role', null,
                 'clients', count(*), 'active', count(*) filter (where cl.active),
                 'at_risk', count(*) filter (where cl.at_risk),
                 'done', coalesce(sum(cl.done), 0), 'planned', coalesce(sum(cl.planned), 0))
          from cl where cl.coach_id is null) q)
    end)
    into v_out;
  return v_out;
end $$;
alter function public.team_insights(integer) owner to app_definer;

-- ───────────────────────── Grants ─────────────────────────

revoke execute on function public.my_client_ids(), public.sees_client(uuid), public.assign_coach(uuid, uuid),
  public.team_insights(integer) from public, anon;
grant  execute on function public.my_client_ids(), public.sees_client(uuid), public.assign_coach(uuid, uuid),
  public.team_insights(integer) to authenticated;
