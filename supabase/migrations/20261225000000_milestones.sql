-- Avatars and milestones.
--  * client_avatars: the look a client put together, one row per client membership. RPC only (set_avatar). The server
--    checks only the form (the known parts, each a short name): the options live in src/lib/look.ts, so a new
--    hairstyle needs no migration; the app draws a name it doesn't know as that part's first option.
--  * milestones: what a client has reached, one row per kind, kept for good (deleting a run later doesn't take the
--    milestone back). RPC only: claim_milestones() counts the caller's own records in their current business and adds
--    what is new, so nobody can award one, to themselves or to others.
--  * They celebrate effort and showing up. Never weight, body fat or waist: goals on those are not counted.
--  * The client reads their own rows; the team reads those of the clients they see (owner all, staff the assigned).
--  * The kinds are mirrored in src/lib/milestones.ts.

create table public.client_avatars (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  user_id     uuid not null,
  look        jsonb not null check (jsonb_typeof(look) = 'object' and length(look::text) <= 500),
  updated_at  timestamptz not null default now(),
  unique (org_id, user_id),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.client_avatars');

create table public.milestones (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null,
  kind       text not null check (kind in ('workouts_1', 'workouts_10', 'workouts_25', 'workouts_50', 'lift_1000', 'lift_5000',
                                           'lift_25000', 'run_mile', 'run_5k', 'foot_marathon', 'swim_1', 'check_ins_4', 'goal_1')),
  earned_at  timestamptz not null default now(),
  unique (org_id, user_id, kind),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.milestones');

create policy self_read on public.client_avatars for select to authenticated using (user_id = auth.uid());
create policy team_read on public.client_avatars for select to authenticated
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
create policy self_read on public.milestones for select to authenticated using (user_id = auth.uid());
create policy team_read on public.milestones for select to authenticated
  using ((select public.is_owner()) or user_id = any ((select public.my_client_ids())::uuid[]));
revoke insert, update, delete on public.client_avatars, public.milestones from anon, authenticated;

-- The client saves (or changes) their look: every part, nothing else. Refusals: not_client, invalid.
create function public.set_avatar(p_look jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c_parts constant text[] := array['skin', 'hair', 'hair_color', 'lips', 'top', 'top_color', 'jewels', 'beard', 'backdrop'];
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if p_look is null or jsonb_typeof(p_look) <> 'object' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if not p_look ?& c_parts
     or exists (select 1 from jsonb_each(p_look) e where e.key <> all (c_parts) or jsonb_typeof(e.value) <> 'string'
                                                       or (e.value #>> '{}') !~ '^[a-z0-9_]{1,20}$') then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  insert into public.client_avatars as a (org_id, user_id, look) values (public.current_org(), auth.uid(), p_look)
  on conflict (org_id, user_id) do update set look = excluded.look, updated_at = now()
  where a.org_id = excluded.org_id and a.user_id = excluded.user_id;
  return jsonb_build_object('ok', true);
end $$;
alter function public.set_avatar(jsonb) owner to app_definer;

-- Adds the milestones the caller has reached and returns only the new ones: {ok, new: [kind, …]}. Refusals: not_client.
create function public.claim_milestones() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_org       uuid := public.current_org();
  v_workouts  bigint;
  v_lifted    numeric;
  v_run       integer;
  v_foot      bigint;
  v_swim      boolean;
  v_check_ins bigint;
  v_goal      boolean;
  v_new       jsonb;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  select count(*) into v_workouts from public.workout_sessions
   where org_id = v_org and user_id = auth.uid() and completed_at is not null;
  select coalesce(sum(l.reps * l.load_kg), 0) into v_lifted
    from public.set_logs l join public.workout_sessions s on s.org_id = l.org_id and s.id = l.session_id
   where s.org_id = v_org and s.user_id = auth.uid() and l.done;
  select coalesce(max(distance_m) filter (where type = 'run'), 0),
         coalesce(sum(distance_m) filter (where type in ('run', 'walk', 'hike')), 0),
         coalesce(bool_or(type = 'swim'), false)
    into v_run, v_foot, v_swim
    from public.activities where org_id = v_org and user_id = auth.uid();
  select count(*) into v_check_ins from public.check_ins where org_id = v_org and user_id = auth.uid();
  select exists (select 1 from public.goals where org_id = v_org and user_id = auth.uid() and status = 'achieved'
                    and metric in ('lift', 'habit', 'custom')) into v_goal;

  with reached (kind) as (
    select k from (values
      ('workouts_1', v_workouts >= 1), ('workouts_10', v_workouts >= 10), ('workouts_25', v_workouts >= 25),
      ('workouts_50', v_workouts >= 50),
      ('lift_1000', v_lifted >= 1000), ('lift_5000', v_lifted >= 5000), ('lift_25000', v_lifted >= 25000),
      ('run_mile', v_run >= 1609), ('run_5k', v_run >= 5000), ('foot_marathon', v_foot >= 42195),
      ('swim_1', v_swim), ('check_ins_4', v_check_ins >= 4), ('goal_1', v_goal)
    ) as m (k, yes) where yes
  ), added as (
    insert into public.milestones (org_id, user_id, kind) select v_org, auth.uid(), kind from reached
    on conflict (org_id, user_id, kind) do nothing
    returning kind
  )
  select coalesce(jsonb_agg(kind), '[]'::jsonb) into v_new from added;
  return jsonb_build_object('ok', true, 'new', v_new);
end $$;
alter function public.claim_milestones() owner to app_definer;

revoke execute on function public.set_avatar(jsonb), public.claim_milestones() from public, anon;
grant  execute on function public.set_avatar(jsonb), public.claim_milestones() to authenticated;
