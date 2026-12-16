-- Phase 5 (Challenges): group challenges for the business's clients, with leaderboards.
--
--  * challenges: the team writes directly (RLS is_team). Dates are LOCAL dates in organizations.timezone
--    (inclusive). metric: workouts (completed workout_sessions), check_ins (check_ins submitted), habit (a daily tick).
--    audience: draft (team only), all (every client), selected (clients in challenge_shares) — as resources.
--    Ended = ends_on before today in the business's timezone (derived, never stored).
--  * challenge_participants / challenge_ticks / leaderboard_privacy: RPC only (join_challenge, leave_challenge,
--    tick_challenge, set_leaderboard_privacy). Joining and leaving close when the challenge ends; a tick is for
--    today only (server now(), business timezone), within the challenge dates, once a day. Leaving deletes the ticks.
--  * challenge_leaderboard(): app_definer, so it reads other participants' activity, but only of the caller's current
--    business (org_scope). Clients get first names (or "A member" when hidden) and no user ids; the team gets full
--    names and ids. Activity counts from starts_on, also before the client joined.
--  * leaderboard_privacy: one row per client membership (not on profiles: guard_profile is an allowlist).

create table public.challenges (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  title        text not null check (length(trim(title)) between 2 and 80),
  description  text check (length(description) <= 500),
  metric       text not null check (metric in ('workouts', 'check_ins', 'habit')),
  starts_on    date not null,
  ends_on      date not null,
  audience     text not null default 'draft' check (audience in ('draft', 'all', 'selected')),
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on <= starts_on + 365)
);
call public.make_tenant_table('public.challenges');

create table public.challenge_shares (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  challenge_id  uuid not null,
  user_id       uuid not null,
  created_at    timestamptz not null default now(),
  unique (org_id, challenge_id, user_id),
  foreign key (org_id, challenge_id) references public.challenges (org_id, id) on delete cascade,
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.challenge_shares');

create table public.challenge_participants (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  challenge_id  uuid not null,
  user_id       uuid not null,
  joined_at     timestamptz not null default now(),
  unique (org_id, challenge_id, user_id),
  foreign key (org_id, challenge_id) references public.challenges (org_id, id) on delete cascade,
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.challenge_participants');

create table public.challenge_ticks (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  challenge_id  uuid not null,
  user_id       uuid not null,
  day           date not null,
  created_at    timestamptz not null default now(),
  unique (org_id, challenge_id, user_id, day),
  foreign key (org_id, challenge_id, user_id)
    references public.challenge_participants (org_id, challenge_id, user_id) on delete cascade
);
call public.make_tenant_table('public.challenge_ticks');

create table public.leaderboard_privacy (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  user_id     uuid not null,
  hide_name   boolean not null default false,
  updated_at  timestamptz not null default now(),
  unique (org_id, user_id),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.leaderboard_privacy');

-- The team writes challenges directly: the server stamps the times (materials_stamp is generic for these columns).
create trigger materials_stamp before insert or update on public.challenges
  for each row execute function public.materials_stamp();

-- ───────────────────────── Policies ─────────────────────────

create policy team_all on public.challenges for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy client_read on public.challenges for select to authenticated
  using (public.my_role() = 'customer' and audience <> 'draft'
         and (audience = 'all'
              or exists (select 1 from public.challenge_shares s
                          where s.org_id = challenges.org_id and s.challenge_id = challenges.id and s.user_id = auth.uid())
              or exists (select 1 from public.challenge_participants p
                          where p.org_id = challenges.org_id and p.challenge_id = challenges.id and p.user_id = auth.uid())));

create policy team_all on public.challenge_shares for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy self_read on public.challenge_shares for select to authenticated using (user_id = auth.uid());

create policy team_read on public.challenge_participants for select to authenticated using (public.is_team());
create policy self_read on public.challenge_participants for select to authenticated using (user_id = auth.uid());
create policy team_read on public.challenge_ticks for select to authenticated using (public.is_team());
create policy self_read on public.challenge_ticks for select to authenticated using (user_id = auth.uid());
create policy team_read on public.leaderboard_privacy for select to authenticated using (public.is_team());
create policy self_read on public.leaderboard_privacy for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.challenge_participants, public.challenge_ticks, public.leaderboard_privacy
  from anon, authenticated;

-- ───────────────────────── RPCs ─────────────────────────

-- Can the calling client see (and so join) this challenge of their current business? Internal helper.
create function public.challenge_open_to_me(p_challenge uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.challenges c
                  where c.id = p_challenge and c.org_id = public.current_org() and c.audience <> 'draft'
                    and (c.audience = 'all'
                         or exists (select 1 from public.challenge_shares s
                                     where s.org_id = c.org_id and s.challenge_id = c.id and s.user_id = auth.uid())
                         or exists (select 1 from public.challenge_participants p
                                     where p.org_id = c.org_id and p.challenge_id = c.id and p.user_id = auth.uid())))
$$;
alter function public.challenge_open_to_me(uuid) owner to app_definer;

-- A client joins a published challenge before it ends. Already in: ok (idempotent).
-- Refusals: not_client, not_found, ended.
create function public.join_challenge(p_challenge uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ends date;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if not public.challenge_open_to_me(p_challenge) then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  select ends_on into v_ends from public.challenges where id = p_challenge and org_id = public.current_org();
  if v_ends < public.org_today() then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  insert into public.challenge_participants (org_id, challenge_id, user_id)
  values (public.current_org(), p_challenge, auth.uid())
  on conflict (org_id, challenge_id, user_id) do nothing;
  return jsonb_build_object('ok', true, 'already', not found);
end $$;
alter function public.join_challenge(uuid) owner to app_definer;

-- A client leaves before the challenge ends; their ticks go with them. Refusals: not_client, not_found, ended.
create function public.leave_challenge(p_challenge uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ends date;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  select c.ends_on into v_ends from public.challenges c
    join public.challenge_participants p on p.org_id = c.org_id and p.challenge_id = c.id and p.user_id = auth.uid()
   where c.id = p_challenge and c.org_id = public.current_org();
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_ends < public.org_today() then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  delete from public.challenge_participants
   where org_id = public.current_org() and challenge_id = p_challenge and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
alter function public.leave_challenge(uuid) owner to app_definer;

-- A participant ticks today's habit (today in the business's timezone). Once a day: again is ok, already.
-- Refusals: not_client, not_found (not joined), not_habit, not_started, ended.
create function public.tick_challenge(p_challenge uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v public.challenges;
  v_today date := public.org_today();
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  select c.* into v from public.challenges c
    join public.challenge_participants p on p.org_id = c.org_id and p.challenge_id = c.id and p.user_id = auth.uid()
   where c.id = p_challenge and c.org_id = public.current_org() and c.audience <> 'draft';
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v.metric <> 'habit' then
    return jsonb_build_object('ok', false, 'reason', 'not_habit');
  end if;
  if v_today < v.starts_on then
    return jsonb_build_object('ok', false, 'reason', 'not_started');
  end if;
  if v_today > v.ends_on then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  insert into public.challenge_ticks (org_id, challenge_id, user_id, day)
  values (v.org_id, v.id, auth.uid(), v_today)
  on conflict (org_id, challenge_id, user_id, day) do nothing;
  return jsonb_build_object('ok', true, 'already', not found, 'day', v_today);
end $$;
alter function public.tick_challenge(uuid) owner to app_definer;

-- A client hides (or shows) their name on the business's leaderboards. Refusals: not_client.
create function public.set_leaderboard_privacy(p_hide boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  insert into public.leaderboard_privacy (org_id, user_id, hide_name)
  values (public.current_org(), auth.uid(), coalesce(p_hide, false))
  on conflict (org_id, user_id) do update set hide_name = excluded.hide_name, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
alter function public.set_leaderboard_privacy(boolean) owner to app_definer;

-- Ranked participants of a challenge of the current business. Team: any challenge, full names and user ids.
-- Client: a challenge open to them; first names or 'A member', no user ids (is_me marks their own row).
-- Anyone else, or another business's challenge: no rows.
create function public.challenge_leaderboard(p_challenge uuid)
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

revoke execute on function public.challenge_open_to_me(uuid) from public, anon, authenticated;
revoke execute on function public.join_challenge(uuid), public.leave_challenge(uuid), public.tick_challenge(uuid),
  public.set_leaderboard_privacy(boolean), public.challenge_leaderboard(uuid) from public, anon;
grant  execute on function public.join_challenge(uuid), public.leave_challenge(uuid), public.tick_challenge(uuid),
  public.set_leaderboard_privacy(boolean), public.challenge_leaderboard(uuid) to authenticated;
