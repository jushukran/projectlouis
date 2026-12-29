-- Cross-org leak test (the "must never break" invariant). Uses the fixture from 01: businesses alpha and beta.
-- Every role of one business tries to read, write and reference the other's rows, directly and through RPCs.
-- Reads must return nothing foreign; afterwards a digest of the victim's rows must be unchanged.
-- Mirrored both ways (beta attacks alpha, alpha attacks beta) to catch one-directional bugs.
-- When you add a tenant table or RPC, add its attack to pg_temp.attack() below.

-- Rows of each tenant table (and identity table) the caller can see that are NOT in the caller's current org.
create function pg_temp.foreign_rows() returns table (tbl text, n bigint) language plpgsql as $$
declare
  t text;
begin
  for t in select c.relname::text from pg_class c
             join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1
  loop
    tbl := t;
    -- A user may see their OWN memberships in other businesses (the business switcher needs them).
    execute format('select count(*) from public.%I x where x.org_id is distinct from public.current_org()'
                   || case when t = 'org_members' then ' and x.user_id <> auth.uid()' else '' end, t) into n;
    return next;
  end loop;
  tbl := 'organizations';
  select count(*) into n from public.organizations where id is distinct from public.current_org()
     and not public.is_org_member(id);
  return next;
  tbl := 'profiles';
  select count(*) into n from public.profiles p where p.id <> auth.uid()
     and not exists (select 1 from public.org_members m where m.user_id = p.id and m.org_id = public.current_org());
  return next;
  tbl := 'org_people';
  select count(*) into n from public.org_people o
   where not exists (select 1 from public.org_members m where m.user_id = o.id and m.org_id = public.current_org());
  return next;
end $$;

-- Fingerprint of every row of one org: tenant tables, its organization row, memberships and members' profiles.
create function pg_temp.digest(p_org uuid) returns text language plpgsql as $$
declare
  t text;
  v text := '';
  d text;
begin
  for t in select c.relname::text from pg_class c
             join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1
  loop
    execute format('select md5(coalesce(string_agg(x::text, '','' order by x::text), '''')) from public.%I x
                     where org_id = $1', t) into d using p_org;
    v := v || t || ':' || d || ';';
  end loop;
  select v || (select o::text from public.organizations o where o.id = p_org)
           || md5(coalesce(string_agg(m::text || p::text, ',' order by m::text), ''))
    into v from public.org_members m join public.profiles p on p.id = m.user_id where m.org_id = p_org;
  return v;
end $$;

-- Runs an attack; errors and refusals are both fine (the digest decides).
create function pg_temp.try(p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
exception when others then
  null;
end $$;

-- Every write path, aimed at the victim org's ids (looked up before `set role`, passed in as text).
create function pg_temp.attack(p_profile text, p_member text, p_invite text, p_org text) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$update public.client_profiles set health_notes = 'pwned' where id = %L$q$, p_profile));
  perform pg_temp.try(format($q$delete from public.client_profiles where id = %L$q$, p_profile));
  perform pg_temp.try(format($q$insert into public.client_profiles (org_id, user_id) values (%L, %L)$q$, p_org, p_member));
  -- save_client_profile writes only the caller's own row in the caller's org; try to steer it at the victim.
  -- (Onboarded attackers are refused as incomplete, so their own org's digest stays put too.)
  perform pg_temp.try(format($q$select public.save_client_profile(%L, false)$q$,
                             jsonb_build_object('org_id', p_org, 'user_id', p_member, 'goals', array['rehab'])));
  perform pg_temp.try(format($q$select public.set_member_role(%L, 'customer')$q$, p_member));
  perform pg_temp.try(format($q$select public.remove_member(%L)$q$, p_member));
  perform pg_temp.try(format($q$select public.revoke_invite(%L)$q$, p_invite));
  perform pg_temp.try(format($q$select public.switch_org(%L)$q$, p_org));
  perform pg_temp.try(format($q$update public.organizations set name = 'pwned' where id = %L$q$, p_org));
  perform pg_temp.try(format($q$update public.profiles set full_name = 'pwned' where id = %L$q$, p_member));
  perform pg_temp.try(format($q$insert into storage.objects (bucket_id, name) values ('org-assets', %L)$q$, p_org || '/logo.png'));
  -- Coach assignment: claim the victim's client, directly or through the RPC; unassign or move theirs.
  perform pg_temp.try(format($q$select public.assign_coach(%L, auth.uid())$q$, p_member));
  perform pg_temp.try(format($q$select public.assign_coach(%L, null)$q$, p_member));
  perform pg_temp.try(format($q$insert into public.client_coaches (org_id, client_id, coach_id) values (%L, %L, auth.uid())$q$,
                             p_org, p_member));
  perform pg_temp.try(format($q$update public.client_coaches set coach_id = auth.uid() where org_id = %L$q$, p_org));
  perform pg_temp.try(format($q$delete from public.client_coaches where org_id = %L$q$, p_org));
end $$;

-- Programs (exercises → programs → workouts → entries; assignments, sessions, set logs). p holds the victim's ids.
create function pg_temp.attack_programs(p jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$update public.exercises set name = 'pwned' where id = %L$q$, p->>'exercise'));
  perform pg_temp.try(format($q$delete from public.exercises where id = %L$q$, p->>'exercise'));
  perform pg_temp.try(format($q$insert into public.exercises (org_id, name) values (%L, 'pwned')$q$, p->>'org_id'));
  perform pg_temp.try(format($q$update public.programs set name = 'pwned' where id = %L$q$, p->>'program'));
  perform pg_temp.try(format($q$delete from public.programs where id = %L$q$, p->>'program'));
  perform pg_temp.try(format($q$insert into public.programs (org_id, name) values (%L, 'pwned')$q$, p->>'org_id'));
  perform pg_temp.try(format($q$update public.workouts set name = 'pwned' where id = %L$q$, p->>'workout'));
  perform pg_temp.try(format($q$delete from public.workouts where id = %L$q$, p->>'workout'));
  perform pg_temp.try(format($q$insert into public.workouts (org_id, program_id, name) values (%L, %L, 'pwned')$q$,
                             p->>'org_id', p->>'program'));
  perform pg_temp.try(format($q$update public.workout_exercises set sets = 9 where id = %L$q$, p->>'entry'));
  perform pg_temp.try(format($q$delete from public.workout_exercises where id = %L$q$, p->>'entry'));
  perform pg_temp.try(format($q$insert into public.workout_exercises (org_id, workout_id, exercise_id, reps) values (%L, %L, %L, 5)$q$,
                             p->>'org_id', p->>'workout', p->>'exercise'));
  perform pg_temp.try(format($q$update public.program_assignments set ended_at = now() where id = %L$q$, p->>'assignment'));
  perform pg_temp.try(format($q$delete from public.program_assignments where id = %L$q$, p->>'assignment'));
  perform pg_temp.try(format($q$insert into public.program_assignments (org_id, program_id, user_id) values (%L, %L, %L)$q$,
                             p->>'org_id', p->>'program', p->>'client'));
  perform pg_temp.try(format($q$update public.workout_sessions set completed_at = now() where id = %L$q$, p->>'session'));
  perform pg_temp.try(format($q$delete from public.workout_sessions where id = %L$q$, p->>'session'));
  perform pg_temp.try(format($q$insert into public.workout_sessions (org_id, user_id, workout_name) values (%L, %L, 'pwned')$q$,
                             p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.set_logs set reps = 99 where session_id = %L$q$, p->>'session'));
  perform pg_temp.try(format($q$delete from public.set_logs where session_id = %L$q$, p->>'session'));
  perform pg_temp.try(format($q$insert into public.set_logs (org_id, session_id, exercise_id, set_no) values (%L, %L, %L, 5)$q$,
                             p->>'org_id', p->>'session', p->>'exercise'));
  -- RPCs, aimed at the victim's client, program, workout and open session.
  perform pg_temp.try(format($q$select public.assign_program(%L, %L)$q$, p->>'client', p->>'program'));
  perform pg_temp.try(format($q$select public.assign_program(%L, null)$q$, p->>'client'));
  perform pg_temp.try(format($q$select public.start_workout(%L)$q$, p->>'workout'));
  perform pg_temp.try(format($q$select public.log_set(%L, %L, 1, 99, 99, null, true)$q$, p->>'session', p->>'entry'));
  perform pg_temp.try(format($q$select public.finish_workout(%L)$q$, p->>'session'));
end $$;

-- Cycle tracking (settings, day logs, guidance). p holds the victim's ids.
create function pg_temp.attack_cycle(p jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$update public.cycle_settings set share_with_team = false where id = %L$q$, p->>'settings'));
  perform pg_temp.try(format($q$delete from public.cycle_settings where id = %L$q$, p->>'settings'));
  perform pg_temp.try(format($q$insert into public.cycle_settings (org_id, user_id) values (%L, %L)$q$, p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.cycle_days set flow = 'heavy' where id = %L$q$, p->>'day'));
  perform pg_temp.try(format($q$delete from public.cycle_days where id = %L$q$, p->>'day'));
  perform pg_temp.try(format($q$insert into public.cycle_days (org_id, user_id, day, flow) values (%L, %L, current_date - 3, 'light')$q$,
                             p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.cycle_guidance set body = 'pwned' where id = %L$q$, p->>'guidance'));
  perform pg_temp.try(format($q$delete from public.cycle_guidance where id = %L$q$, p->>'guidance'));
  perform pg_temp.try(format($q$insert into public.cycle_guidance (org_id, phase, topic, title, body)
                               values (%L, 'luteal', 'nutrition', 'pwned', 'pwned')$q$, p->>'org_id'));
  -- log_cycle_day / save_cycle_settings take no ids: they write only the caller's own rows in current_org(), so
  -- the only way at a victim is switch_org (attacked above). Calling them here would change the attacker's org.
  perform pg_temp.try($q$select public.seed_cycle_guidance()$q$);
end $$;

-- Materials & classes (resources, shares, Storage objects, classes, bookings). p holds the victim's ids.
create function pg_temp.attack_materials(p jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$update public.resources set title = 'pwned', audience = 'all' where id = %L$q$, p->>'resource'));
  perform pg_temp.try(format($q$delete from public.resources where id = %L$q$, p->>'resource'));
  perform pg_temp.try(format($q$insert into public.resources (org_id, title, kind, url) values (%L, 'pwned', 'link', 'https://x.test')$q$,
                             p->>'org_id'));
  perform pg_temp.try(format($q$insert into public.resource_shares (org_id, resource_id, user_id) values (%L, %L, %L)$q$,
                             p->>'org_id', p->>'resource', p->>'client'));
  perform pg_temp.try(format($q$delete from public.resource_shares where resource_id = %L$q$, p->>'resource'));
  perform pg_temp.try(format($q$update public.classes set capacity = 1000 where id = %L$q$, p->>'class'));
  perform pg_temp.try(format($q$delete from public.classes where id = %L$q$, p->>'class'));
  perform pg_temp.try(format($q$insert into public.classes (org_id, title, starts_at, duration_min, location, capacity)
                               values (%L, 'pwned', now() + interval '1 day', 30, 'Gym', 5)$q$, p->>'org_id'));
  perform pg_temp.try(format($q$delete from public.class_bookings where class_id = %L$q$, p->>'class'));
  perform pg_temp.try(format($q$insert into public.class_bookings (org_id, class_id, user_id) values (%L, %L, auth.uid())$q$,
                             p->>'org_id', p->>'class'));
  perform pg_temp.try(format($q$select public.book_class(%L)$q$, p->>'class'));
  perform pg_temp.try(format($q$select public.cancel_booking(%L)$q$, p->>'class'));
  -- Storage: plant a file in the victim's resource folder, overwrite or delete theirs.
  perform pg_temp.try(format($q$insert into storage.objects (bucket_id, name) values ('resources', %L)$q$,
                             (p->>'org_id') || '/' || (p->>'resource') || '/planted.pdf'));
  perform pg_temp.try(format($q$update storage.objects set name = name || '.x' where bucket_id = 'resources' and name = %L$q$, p->>'object'));
  perform pg_temp.try(format($q$delete from storage.objects where bucket_id = 'resources' and name = %L$q$, p->>'object'));
end $$;

-- Goals & monitoring (goals, metrics, photos + Storage, check-ins, messages). p holds the victim's ids.
create function pg_temp.attack_monitoring(p jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$update public.goals set title = 'pwned' where id = %L$q$, p->>'goal'));
  perform pg_temp.try(format($q$delete from public.goals where id = %L$q$, p->>'goal'));
  perform pg_temp.try(format($q$insert into public.goals (org_id, user_id, title, metric, target_value) values (%L, %L, 'pwned', 'habit', 3)$q$,
                             p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.body_metrics set weight_kg = 99 where id = %L$q$, p->>'metric'));
  perform pg_temp.try(format($q$delete from public.body_metrics where id = %L$q$, p->>'metric'));
  perform pg_temp.try(format($q$insert into public.body_metrics (org_id, user_id, measured_on, weight_kg) values (%L, %L, current_date - 9, 50)$q$,
                             p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.progress_photos set pose = 'back' where id = %L$q$, p->>'photo'));
  perform pg_temp.try(format($q$delete from public.progress_photos where id = %L$q$, p->>'photo'));
  perform pg_temp.try(format($q$insert into public.progress_photos (org_id, user_id, taken_on, pose, file_path)
                               select %L, %L, current_date, 'side', %L || '/' || %L || '/' || g || '.jpg' from gen_random_uuid() g$q$,
                             p->>'org_id', p->>'client', p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.check_ins set coach_reply = 'pwned', replied_at = now() where id = %L$q$, p->>'check_in'));
  perform pg_temp.try(format($q$delete from public.check_ins where id = %L$q$, p->>'check_in'));
  perform pg_temp.try(format($q$select public.reply_check_in(%L, 'pwned')$q$, p->>'check_in'));
  perform pg_temp.try(format($q$update public.messages set body = 'pwned' where id = %L$q$, p->>'message'));
  perform pg_temp.try(format($q$delete from public.messages where id = %L$q$, p->>'message'));
  perform pg_temp.try(format($q$insert into public.messages (org_id, client_id, sender_id, body) values (%L, %L, auth.uid(), 'pwned')$q$,
                             p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$select public.send_message(%L, 'pwned')$q$, p->>'client'));
  -- Storage: plant a file in the victim client's folder (with or without their photo id), rename or delete theirs.
  perform pg_temp.try(format($q$insert into storage.objects (bucket_id, name) values ('progress-photos', %L)$q$,
                             (p->>'org_id') || '/' || (p->>'client') || '/planted.jpg'));
  perform pg_temp.try(format($q$update storage.objects set name = name || '.x' where bucket_id = 'progress-photos' and name = %L$q$, p->>'object'));
  perform pg_temp.try(format($q$delete from storage.objects where bucket_id = 'progress-photos' and name = %L$q$, p->>'object'));
end $$;

-- Challenges (challenge, its share, participant, tick, privacy) and the client RPCs aimed at the victim's challenge.
create function pg_temp.attack_challenges(p jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$update public.challenges set title = 'pwned', audience = 'all' where id = %L$q$, p->>'challenge'));
  perform pg_temp.try(format($q$insert into public.challenges (org_id, title, metric, starts_on, ends_on, audience)
                               values (%L, 'pwned', 'habit', current_date, current_date, 'all')$q$, p->>'org_id'));
  perform pg_temp.try(format($q$delete from public.challenge_shares where id = %L$q$, p->>'share'));
  perform pg_temp.try(format($q$insert into public.challenge_shares (org_id, challenge_id, user_id) values (%L, %L, auth.uid())$q$,
                             p->>'org_id', p->>'challenge'));
  perform pg_temp.try(format($q$insert into public.challenge_participants (org_id, challenge_id, user_id) values (%L, %L, auth.uid())$q$,
                             p->>'org_id', p->>'challenge'));
  perform pg_temp.try(format($q$insert into public.challenge_ticks (org_id, challenge_id, user_id, day) values (%L, %L, %L, current_date - 1)$q$,
                             p->>'org_id', p->>'challenge', p->>'client'));
  perform pg_temp.try(format($q$update public.leaderboard_privacy set hide_name = false where id = %L$q$, p->>'privacy'));
  perform pg_temp.try(format($q$delete from public.leaderboard_privacy where id = %L$q$, p->>'privacy'));
  perform pg_temp.try(format($q$delete from public.challenge_ticks where id = %L$q$, p->>'tick'));
  perform pg_temp.try(format($q$delete from public.challenge_participants where id = %L$q$, p->>'participant'));
  perform pg_temp.try(format($q$select public.join_challenge(%L)$q$, p->>'challenge'));
  perform pg_temp.try(format($q$select public.tick_challenge(%L)$q$, p->>'challenge'));
  perform pg_temp.try(format($q$select public.leave_challenge(%L)$q$, p->>'challenge'));
  perform pg_temp.try(format($q$delete from public.challenges where id = %L$q$, p->>'challenge'));
end $$;

-- Freemium (entitlements, comps) aimed at the victim's client and comp.
create function pg_temp.attack_freemium(p jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.try(format($q$insert into public.client_entitlements (org_id, user_id, feature, source) values (%L, %L, 'library', 'comp')$q$,
                             p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$insert into public.client_entitlements (org_id, user_id, feature, source) values (%L, auth.uid(), 'premium', 'comp')$q$,
                             p->>'org_id'));
  perform pg_temp.try(format($q$update public.client_entitlements set expires_at = null where id = %L$q$, p->>'entitlement'));
  perform pg_temp.try(format($q$select public.comp_client(%L, 'library', null)$q$, p->>'client'));
  perform pg_temp.try(format($q$select public.end_comp(%L, 'premium')$q$, p->>'client'));
  perform pg_temp.try(format($q$delete from public.client_entitlements where id = %L$q$, p->>'entitlement'));
end $$;

-- Activities (activity, its route, the sharing switch) aimed at the victim's client.
create function pg_temp.attack_activities(p jsonb) returns void language plpgsql as $$
begin
  -- Avatars and milestones: RPC only, and the RPCs take no ids; aim the tables directly.
  perform pg_temp.try(format($q$insert into public.client_avatars (org_id, user_id, look) values (%L, %L, '{}')
                                on conflict (org_id, user_id) do update set look = '{}'$q$, p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.client_avatars set look = '{}' where user_id = %L$q$, p->>'client'));
  perform pg_temp.try(format($q$delete from public.client_avatars where user_id = %L$q$, p->>'client'));
  perform pg_temp.try(format($q$insert into public.milestones (org_id, user_id, kind) values (%L, %L, 'goal_1')$q$, p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$delete from public.milestones where user_id = %L$q$, p->>'client'));
  perform pg_temp.try(format($q$insert into public.activities (org_id, user_id, type, source, started_at, duration_s)
                                values (%L, %L, 'run', 'manual', now() - interval '1 hour', 600)$q$, p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.activities set distance_m = 1 where id = %L$q$, p->>'activity'));
  perform pg_temp.try(format($q$insert into public.activity_routes (org_id, activity_id, polyline) values (%L, %L, '??')$q$,
                             p->>'org_id', p->>'activity'));
  perform pg_temp.try(format($q$update public.activity_routes set polyline = '??' where id = %L$q$, p->>'route'));
  perform pg_temp.try(format($q$update public.activity_settings set share_routes = false where id = %L$q$, p->>'settings'));
  perform pg_temp.try(format($q$delete from public.activity_routes where id = %L$q$, p->>'route'));
  perform pg_temp.try(format($q$delete from public.activity_settings where id = %L$q$, p->>'settings'));
  perform pg_temp.try(format($q$select public.delete_activity(%L)$q$, p->>'activity'));
  perform pg_temp.try(format($q$delete from public.activities where id = %L$q$, p->>'activity'));
  perform pg_temp.try(format($q$insert into public.health_days (org_id, user_id, source, day, steps)
                                values (%L, %L, 'apple_health', current_date - 3, 1)$q$, p->>'org_id', p->>'client'));
  perform pg_temp.try(format($q$update public.health_days set steps = 1 where id = %L$q$, p->>'health_day'));
  perform pg_temp.try(format($q$update public.activity_settings set share_health = false where id = %L$q$, p->>'settings'));
  perform pg_temp.try(format($q$delete from public.health_days where id = %L$q$, p->>'health_day'));
end $$;

grant execute on function pg_temp.foreign_rows(), pg_temp.try(text), pg_temp.attack(text, text, text, text),
  pg_temp.attack_programs(jsonb), pg_temp.attack_cycle(jsonb), pg_temp.attack_materials(jsonb),
  pg_temp.attack_monitoring(jsonb), pg_temp.attack_challenges(jsonb), pg_temp.attack_freemium(jsonb),
  pg_temp.attack_activities(jsonb) to authenticated;

-- Program fixture in each business: the owner builds and assigns, the client logs one set of an open session.
create temp table prog (org text primary key, ids jsonb);
grant select, insert on prog to authenticated;
do $$
declare
  o text;
  v jsonb;
begin
  foreach o in array array['a', 'b'] loop
    perform pg_temp.act_as('owner@' || o || '.test');
    set local role authenticated;
    insert into public.exercises (name, muscles) values ('Squat ' || o, '{quads}') returning jsonb_build_object('exercise', id) into v;
    insert into public.programs (name) values ('Plan ' || o) returning v || jsonb_build_object('program', id) into v;
    insert into public.workouts (program_id, name) values ((v->>'program')::uuid, 'Day 1') returning v || jsonb_build_object('workout', id) into v;
    insert into public.workout_exercises (workout_id, exercise_id, reps) values ((v->>'workout')::uuid, (v->>'exercise')::uuid, 8)
      returning v || jsonb_build_object('entry', id, 'org_id', org_id) into v;
    v := v || jsonb_build_object('client', (select user_id from public.org_members where role = 'customer'
                                              and user_id = (select id from public.profiles where email = 'cust@' || o || '.test')));
    v := v || jsonb_build_object('assignment', public.assign_program((v->>'client')::uuid, (v->>'program')::uuid) ->> 'id');
    reset role;
    perform pg_temp.act_as('cust@' || o || '.test');
    set local role authenticated;
    v := v || jsonb_build_object('session', public.start_workout((v->>'workout')::uuid) ->> 'session_id');
    if not (public.log_set((v->>'session')::uuid, (v->>'entry')::uuid, 1, 8, 20, null, true) ->> 'ok')::boolean then
      raise exception 'FAIL: fixture log_set';
    end if;
    insert into prog values (case o when 'a' then 'alpha' else 'beta' end, v);
    reset role;
  end loop;
end $$;
select pg_temp.check((select count(*) from prog where (select count(*) from jsonb_each_text(ids) where value is not null) = 8) = 2,
  'fixture: both businesses have an exercise, program, workout, entry, assignment and an open logged session');

-- Cycle fixture in each business: the owner seeds guidance; the client logs yesterday (sharing on by default).
create temp table cyc (org text primary key, ids jsonb);
grant select on cyc to authenticated;
do $$
declare
  o text;
begin
  foreach o in array array['a', 'b'] loop
    perform pg_temp.act_as('owner@' || o || '.test');
    set local role authenticated;
    if (public.seed_cycle_guidance() ->> 'added')::int <> 12 then raise exception 'FAIL: fixture seed_cycle_guidance'; end if;
    reset role;
    perform pg_temp.act_as('cust@' || o || '.test');
    set local role authenticated;
    if not (public.log_cycle_day(current_date - 1, 'medium', '{cramps,bloating}', null, null, 36.45) ->> 'ok')::boolean then
      raise exception 'FAIL: fixture log_cycle_day';
    end if;
    reset role;
  end loop;
end $$;
insert into cyc
select s, jsonb_build_object('org_id', pg_temp.org(s),
         'client', (select user_id from public.cycle_days where org_id = pg_temp.org(s)),
         'settings', (select id from public.cycle_settings where org_id = pg_temp.org(s)),
         'day', (select id from public.cycle_days where org_id = pg_temp.org(s)),
         'guidance', (select id from public.cycle_guidance where org_id = pg_temp.org(s) and phase = 'follicular' and topic = 'nutrition'))
  from unnest(array['alpha', 'beta']) s;
select pg_temp.check((select count(*) from cyc where (select count(*) from jsonb_each_text(ids) where value is not null) = 5) = 2,
  'fixture: both businesses have a client cycle log, settings and a guidance block');

-- Materials fixture in each business: the owner publishes a file (with its Storage object) and schedules a class;
-- the client books it.
create temp table mat (org text primary key, ids jsonb);
grant select, insert on mat to authenticated;
do $$
declare
  o text;
  v jsonb;
  r uuid := gen_random_uuid();
begin
  foreach o in array array['a', 'b'] loop
    r := gen_random_uuid();
    perform pg_temp.act_as('owner@' || o || '.test');
    set local role authenticated;
    insert into public.resources (id, title, kind, file_path, file_name, mime_type, topics, audience)
    values (r, 'Guide ' || o, 'file', public.current_org() || '/' || r || '/guide.pdf', 'guide.pdf', 'application/pdf', '{nutrition}', 'all')
    returning jsonb_build_object('resource', id, 'object', file_path, 'org_id', org_id) into v;
    insert into storage.objects (bucket_id, name) values ('resources', v->>'object');
    insert into public.classes (title, starts_at, duration_min, online_url, capacity)
    values ('Webinar ' || o, now() + interval '2 days', 60, 'https://meet.test/' || o, 5)
    returning v || jsonb_build_object('class', id) into v;
    reset role;
    perform pg_temp.act_as('cust@' || o || '.test');
    set local role authenticated;
    if not (public.book_class((v->>'class')::uuid) ->> 'ok')::boolean then raise exception 'FAIL: fixture book_class'; end if;
    v := v || jsonb_build_object('client', auth.uid());
    insert into mat values (case o when 'a' then 'alpha' else 'beta' end, v);
    reset role;
  end loop;
end $$;
select pg_temp.check((select count(*) from mat where (select count(*) from jsonb_each_text(ids) where value is not null) = 5) = 2
                 and (select count(*) from public.class_bookings) = 2 and (select count(*) from storage.objects where bucket_id = 'resources') = 2,
  'fixture: both businesses have a published file in Storage and a class their client booked');
create temp table objects_before as select bucket_id, name from storage.objects where bucket_id = 'resources';

-- Monitoring fixture in each business: the owner sets the client a goal; the client logs metrics, a photo (with its
-- Storage object), checks in and messages the coach.
create temp table mon (org text primary key, ids jsonb);
grant select, insert on mon to authenticated;
do $$
declare
  o text;
  v jsonb;
  ph uuid;
begin
  foreach o in array array['a', 'b'] loop
    perform pg_temp.act_as('owner@' || o || '.test');
    set local role authenticated;
    insert into public.goals (user_id, title, metric, start_value, target_value)
    values (pg_temp.uid('cust@' || o || '.test'), 'Goal ' || o, 'weight', 70, 65)
    returning jsonb_build_object('goal', id, 'org_id', org_id, 'client', user_id) into v;
    reset role;
    perform pg_temp.act_as('cust@' || o || '.test');
    set local role authenticated;
    if not (public.log_body_metrics(current_date - 1, 70, 25, null, null, null, null, null) ->> 'ok')::boolean then
      raise exception 'FAIL: fixture log_body_metrics';
    end if;
    ph := gen_random_uuid();
    insert into public.progress_photos (id, user_id, taken_on, pose, file_path)
    values (ph, auth.uid(), current_date, 'front', public.current_org() || '/' || auth.uid() || '/' || ph || '.jpg');
    insert into storage.objects (bucket_id, name) values ('progress-photos', public.current_org() || '/' || auth.uid() || '/' || ph || '.jpg');
    v := v || jsonb_build_object('metric', (select id from public.body_metrics), 'photo', ph,
                                 'object', public.current_org() || '/' || auth.uid() || '/' || ph || '.jpg',
                                 'check_in', public.submit_check_in(3, 3, 3, 3, 3, 'most', 'ok') ->> 'id',
                                 'message', public.send_message(null, 'Hello ' || o) ->> 'id');
    insert into mon values (case o when 'a' then 'alpha' else 'beta' end, v);
    reset role;
  end loop;
end $$;
select pg_temp.check((select count(*) from mon where (select count(*) from jsonb_each_text(ids) where value is not null) = 8) = 2
                 and (select count(*) from storage.objects where bucket_id = 'progress-photos') = 2,
  'fixture: both businesses have a client goal, metrics, a photo in Storage, a check-in and a message');
create temp table photos_before as select name from storage.objects where bucket_id = 'progress-photos';

-- Challenge fixture in each business: the owner publishes a habit challenge to the client, who joins, ticks today
-- and hides their name.
create temp table chal (org text primary key, ids jsonb);
grant select, insert on chal to authenticated;
do $$
declare
  o text;
  v jsonb;
begin
  foreach o in array array['a', 'b'] loop
    perform pg_temp.act_as('owner@' || o || '.test');
    set local role authenticated;
    insert into public.challenges (title, metric, starts_on, ends_on, audience)
    values ('Challenge ' || o, 'habit', public.org_today() - 1, public.org_today() + 5, 'selected')
    returning jsonb_build_object('challenge', id, 'org_id', org_id) into v;
    insert into public.challenge_shares (challenge_id, user_id) values ((v->>'challenge')::uuid, pg_temp.uid('cust@' || o || '.test'))
    returning v || jsonb_build_object('share', id, 'client', user_id) into v;
    reset role;
    perform pg_temp.act_as('cust@' || o || '.test');
    set local role authenticated;
    if not ((public.join_challenge((v->>'challenge')::uuid) ->> 'ok')::boolean
            and (public.tick_challenge((v->>'challenge')::uuid) ->> 'ok')::boolean
            and (public.set_leaderboard_privacy(true) ->> 'ok')::boolean) then
      raise exception 'FAIL: fixture join/tick/privacy';
    end if;
    v := v || jsonb_build_object('participant', (select id from public.challenge_participants), 'tick', (select id from public.challenge_ticks),
                                 'privacy', (select id from public.leaderboard_privacy));
    insert into chal values (case o when 'a' then 'alpha' else 'beta' end, v);
    reset role;
  end loop;
end $$;
select pg_temp.check((select count(*) from chal where (select count(*) from jsonb_each_text(ids) where value is not null) = 7) = 2,
  'fixture: both businesses have a shared challenge their client joined, ticked and hid their name on');

-- Freemium fixture in each business: the owner turns the paywall on and comps the client premium for 30 days.
create temp table frm (org text primary key, ids jsonb);
grant select, insert on frm to authenticated;
do $$
declare
  o text;
begin
  foreach o in array array['a', 'b'] loop
    perform pg_temp.act_as('owner@' || o || '.test');
    set local role authenticated;
    if not ((public.set_paywall(true) ->> 'ok')::boolean
            and (public.comp_client(pg_temp.uid('cust@' || o || '.test'), 'premium', 30) ->> 'ok')::boolean) then
      raise exception 'FAIL: fixture paywall/comp';
    end if;
    insert into frm select case o when 'a' then 'alpha' else 'beta' end,
                           jsonb_build_object('entitlement', e.id, 'client', e.user_id, 'org_id', e.org_id)
      from public.client_entitlements e;
    reset role;
  end loop;
end $$;
select pg_temp.check((select count(*) from frm where (select count(*) from jsonb_each_text(ids) where value is not null) = 3) = 2,
  'fixture: both businesses have the paywall on and a comped client');

-- Activity fixture in each business: the client records a GPS run with its route and shares routes, then imports
-- a watch workout and a health day.
create temp table act (org text primary key, ids jsonb);
grant select, insert on act to authenticated;
do $$
declare
  o text;
  r jsonb;
begin
  foreach o in array array['a', 'b'] loop
    perform pg_temp.act_as('cust@' || o || '.test');
    set local role authenticated;
    r := public.log_activity('run', 'gps', now() - interval '1 hour', 1800, 5000, null, '_p~iF~ps|U_ulLnnqC');
    if not ((public.set_avatar('{"skin":"cocoa","hair":"bob","hair_color":"black","lips":"natural","top":"tee","top_color":"ink","jewels":"none","beard":"none","backdrop":"sea"}') ->> 'ok')::boolean and public.claim_milestones() -> 'new' @> '["run_mile", "run_5k"]') then
      raise exception 'FAIL: fixture avatar and milestones';
    end if;
    if not ((r ->> 'ok')::boolean and (public.set_activity_sharing(true) ->> 'ok')::boolean) then
      raise exception 'FAIL: fixture activity %', r;
    end if;
    r := public.import_health('apple_health',
           jsonb_build_array(jsonb_build_object('id', 'W-' || o, 'type', 'walk', 'started_at', now() - interval '3 hours',
                                                'duration_s', 1200, 'distance_m', 1500)),
           jsonb_build_array(jsonb_build_object('day', current_date, 'steps', 8000, 'resting_hr', 60)));
    if not ((r ->> 'workouts')::int = 1 and (r ->> 'days')::int = 1) then
      raise exception 'FAIL: fixture health import %', r;
    end if;
    insert into act select case o when 'a' then 'alpha' else 'beta' end,
                           jsonb_build_object('activity', a.id, 'client', a.user_id, 'org_id', a.org_id,
                                              'route', (select id from public.activity_routes),
                                              'settings', (select id from public.activity_settings),
                                              'health_day', (select id from public.health_days))
      from public.activities a where a.source = 'gps';
    reset role;
  end loop;
end $$;
select pg_temp.check((select count(*) from act where (select count(*) from jsonb_each_text(ids) where value is not null) = 6) = 2,
  'fixture: both businesses have a client''s GPS activity with a shared route, a watch workout and a health day');

-- Victim targets, read as postgres.
create temp table target (org text primary key, profile text, member text, invite text, org_id text);
grant select on target to authenticated;
insert into target
select s, (select id::text from public.client_profiles where org_id = pg_temp.org(s) limit 1),
       -- A member of this business only (staff@a.test is in both, so the other owner may legitimately manage them).
       (select m.user_id::text from public.org_members m where m.org_id = pg_temp.org(s) and m.role = 'customer'
           and not exists (select 1 from public.org_members o where o.user_id = m.user_id and o.org_id <> m.org_id)
         order by m.created_at limit 1),
       null, pg_temp.org(s)::text
  from unnest(array['alpha', 'beta']) s;
-- An open invite in each org to try to revoke.
select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('pending-a@x.test', 'staff');
reset role;
select pg_temp.act_as('owner@b.test');
set role authenticated;
select public.create_invite('pending-b@x.test', 'staff');
reset role;
update target set invite = (select id::text from public.org_invites where org_id = target.org_id::uuid and accepted_at is null limit 1)
 where org is not null;
select pg_temp.check((select count(*) from target where profile is not null and member is not null and invite is not null) = 2,
  'fixture: both businesses have a client profile, a single-business member and an open invite');

create temp table before as select org, pg_temp.digest(org_id::uuid) as d from target;

-- ───────────────────────── Reads ─────────────────────────

do $$
declare
  e text;
  r record;
begin
  foreach e in array array['owner@a.test', 'staff@a.test', 'cust@a.test',
                           'owner@b.test', 'staff@b.test', 'cust@b.test', 'walkin@b.test'] loop
    perform pg_temp.act_as(e);
    set local role authenticated;
    for r in select * from pg_temp.foreign_rows() where n > 0 loop
      raise exception 'FAIL: % sees % foreign rows in %', e, r.n, r.tbl;
    end loop;
    reset role;
  end loop;
end $$;
select pg_temp.check(true, 'no role in either business sees a row of the other (every tenant table, profiles, orgs)');

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_profiles) = 1
                 and (select user_id from public.client_profiles) = auth.uid(), 'a client sees only their own intake answers');
select pg_temp.check((select count(*) from public.profiles) = 1, 'a customer sees only their own profile');
select pg_temp.check((select count(*) from public.programs) = 1 and (select count(*) from public.exercises) = 1
                 and (select count(*) from public.set_logs) = 1, 'a client sees their own program, its exercise and their log');
select pg_temp.check((select count(*) from public.cycle_days) = 1 and (select count(*) from public.cycle_settings) = 1
                 and (select count(*) from public.cycle_guidance) = 12, 'a client sees their own cycle log and the business''s guidance');
select pg_temp.check((select count(*) from public.resources) = 1 and (select count(*) from public.classes) = 1
                 and (select count(*) from storage.objects where bucket_id = 'resources') = 1
                 and (select public.booked_count(c) from public.classes c) = 1,
  'a client sees their business''s file, its Storage object, the class and its booked count');
select pg_temp.check(public.booked_count(jsonb_populate_record(null::public.classes,
                       jsonb_build_object('id', (select ids->>'class' from mat where org = 'beta'),
                                          'org_id', (select ids->>'org_id' from mat where org = 'beta')))) = 0,
  'booked_count on a forged row of another business counts 0');
select pg_temp.check((select count(*) from public.goals) = 1 and (select count(*) from public.body_metrics) = 1
                 and (select count(*) from public.progress_photos) = 1 and (select count(*) from public.check_ins) = 1
                 and (select count(*) from public.messages) = 1
                 and (select count(*) from storage.objects where bucket_id = 'progress-photos') = 1,
  'a client sees their own goal, metrics, photo and its file, check-in and thread');
select pg_temp.check((select count(*) from public.challenges) = 1 and (select count(*) from public.challenge_ticks) = 1
                 and (select count(*) from public.challenge_leaderboard((select (ids->>'challenge')::uuid from chal where org = 'alpha'))) = 1
                 and not exists (select 1 from public.challenge_leaderboard((select (ids->>'challenge')::uuid from chal where org = 'beta'))),
  'a client sees their challenge and its leaderboard, and no leaderboard of another business''s challenge');
select pg_temp.check((select count(*) from public.client_entitlements) = 1 and (public.my_access() ->> 'library')::boolean,
  'a comped client sees their own entitlement and has access in their business');
select pg_temp.check((select count(*) from public.activities) = 2 and (select count(*) from public.activity_routes) = 1
                 and (select count(*) from public.activity_settings) = 1 and (select count(*) from public.health_days) = 1
                 and public.delete_activity((select (ids->>'activity')::uuid from act where org = 'beta')) ->> 'reason' = 'not_found',
  'a client sees their own activity, route and setting, and can''t delete another business''s activity');
reset role;
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.activities) = 2 and (select count(*) from public.activity_routes) = 1
                 and (select count(*) from public.health_days) = 1
                 and not exists (select 1 from public.activities where id = (select (ids->>'activity')::uuid from act where org = 'beta'))
                 and not exists (select 1 from public.health_days where id = (select (ids->>'health_day')::uuid from act where org = 'beta')),
  'an owner sees their own client''s activities, shared route and health day, none of another business');
select pg_temp.check(not exists (select 1 from public.challenge_leaderboard((select (ids->>'challenge')::uuid from chal where org = 'beta'))),
  'an owner reads no leaderboard of another business''s challenge');
reset role;

select pg_temp.act_as('walkin@b.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_profiles) = 0, 'a pending member sees no intake answers');
select pg_temp.check(public.save_client_profile('{"goals": ["rehab"]}') ->> 'reason' = 'not_client',
  'a pending member can''t write intake answers');
select pg_temp.check((select count(*) from public.exercises) + (select count(*) from public.programs)
                   + (select count(*) from public.workout_sessions) = 0, 'a pending member sees no exercises, programs or logs');
select pg_temp.check(public.start_workout((select (ids->>'workout')::uuid from prog where org = 'beta')) ->> 'reason' = 'not_client',
  'a pending member can''t start a workout');
select pg_temp.check((select count(*) from public.cycle_days) + (select count(*) from public.cycle_settings)
                   + (select count(*) from public.cycle_guidance) = 0, 'a pending member sees no cycle logs, settings or guidance');
select pg_temp.check(public.log_cycle_day(current_date, 'light', null, null, null, null) ->> 'reason' = 'not_client'
                 and public.save_cycle_settings('regular', null, true) ->> 'reason' = 'not_client',
  'a pending member can''t log a cycle day or save cycle settings');
select pg_temp.check((select count(*) from public.resources) + (select count(*) from public.classes)
                   + (select count(*) from storage.objects where bucket_id = 'resources') = 0,
  'a pending member sees no resources, files or classes');
select pg_temp.check(public.book_class((select (ids->>'class')::uuid from mat where org = 'beta')) ->> 'reason' = 'not_client',
  'a pending member can''t book a class');
select pg_temp.check((select count(*) from public.challenges) + (select count(*) from public.challenge_participants)
                   + (select count(*) from public.challenge_leaderboard((select (ids->>'challenge')::uuid from chal where org = 'beta'))) = 0
                 and public.join_challenge((select (ids->>'challenge')::uuid from chal where org = 'beta')) ->> 'reason' = 'not_client'
                 and public.set_leaderboard_privacy(true) ->> 'reason' = 'not_client',
  'a pending member sees no challenges or leaderboards and can''t join or set privacy');
select pg_temp.check((select count(*) from public.goals) + (select count(*) from public.body_metrics)
                   + (select count(*) from public.progress_photos) + (select count(*) from public.check_ins)
                   + (select count(*) from public.messages) + (select count(*) from public.client_flags())
                   + (select count(*) from storage.objects where bucket_id = 'progress-photos') = 0,
  'a pending member sees no goals, metrics, photos, check-ins, messages or flags');
select pg_temp.check(public.submit_check_in(3, 3, 3, 3, 3, 'all', null) ->> 'reason' = 'not_client'
                 and public.log_body_metrics(current_date, 60, null, null, null, null, null, null) ->> 'reason' = 'not_client'
                 and public.reply_check_in((select (ids->>'check_in')::uuid from mon where org = 'beta'), 'x') ->> 'reason' = 'not_team',
  'a pending member can''t check in, log metrics or reply');
select pg_temp.check((select count(*) from public.client_entitlements) + (select count(*) from public.locked_content()) = 0
                 and public.comp_client((select (ids->>'client')::uuid from frm where org = 'beta'), 'premium', null) ->> 'reason' = 'owner_only'
                 and public.set_paywall(false) ->> 'reason' = 'owner_only',
  'a pending member sees no entitlements or locked content and can''t comp or switch the paywall');
select pg_temp.check((select count(*) from public.activities) + (select count(*) from public.activity_routes)
                   + (select count(*) from public.activity_settings) + (select count(*) from public.health_days) = 0
                 and public.import_health('apple_health', '[]', '[]') ->> 'reason' = 'not_client'
                 and public.set_health_sharing(false) ->> 'reason' = 'not_client'
                 and public.clear_health_days() ->> 'reason' = 'not_client'
                 and public.log_activity('run', 'manual', now() - interval '1 hour', 600, null, null, null) ->> 'reason' = 'not_client'
                 and public.set_activity_sharing(true) ->> 'reason' = 'not_client'
                 and public.delete_activity((select (ids->>'activity')::uuid from act where org = 'beta')) ->> 'reason' = 'not_client',
  'a pending member sees no activities and can''t log, share or delete one');
reset role;

-- Insights list only the caller's business, for every team member of beta.
do $$
declare
  e text;
  j jsonb;
begin
  foreach e in array array['owner@b.test', 'staff@b.test'] loop
    perform pg_temp.act_as(e);
    set local role authenticated;
    j := public.team_insights(90);
    reset role;
    if j->>'ok' <> 'true'
       or exists (select 1 from jsonb_array_elements(j->'clients') c
                   where not exists (select 1 from public.org_members m where m.org_id = pg_temp.org('beta')
                                        and m.user_id = (c->>'user_id')::uuid))
       or exists (select 1 from jsonb_array_elements(coalesce(nullif(j->'coaches', 'null'), '[]')) c
                   where c->>'coach_id' is not null
                     and not exists (select 1 from public.org_members m where m.org_id = pg_temp.org('beta')
                                        and m.user_id = (c->>'coach_id')::uuid)) then
      raise exception 'FAIL: % insights show another business''s clients or coaches', e;
    end if;
  end loop;
  raise notice 'ok   beta''s owner and staff get insights about beta''s people only';
end $$;

-- One person in two businesses sees only the current one.
select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_profiles where user_id = pg_temp.uid('cust@b.test')) = 0
                 and (select count(*) from public.client_profiles) = 1, 'two-business staff in alpha: only alpha''s client');
select public.switch_org(pg_temp.org('beta'));
select pg_temp.check((select count(*) from public.client_profiles where user_id = pg_temp.uid('cust@a.test')) = 0
                 and (select count(*) from public.client_profiles where user_id = pg_temp.uid('cust@b.test')) = 1,
  'after switching: only beta''s client');
select public.switch_org(pg_temp.org('alpha'));
reset role;

-- ───────────────────────── Writes, both directions ─────────────────────────

do $$
declare
  e text;
  t target;
begin
  foreach e in array array['owner@b.test', 'staff@b.test', 'cust@b.test', 'walkin@b.test'] loop
    select * into t from target where org = 'alpha';
    perform pg_temp.act_as(e);
    set local role authenticated;
    perform pg_temp.attack(t.profile, t.member, t.invite, t.org_id);
    perform pg_temp.attack_programs((select ids from prog where org = t.org));
    perform pg_temp.attack_cycle((select ids from cyc where org = t.org));
    perform pg_temp.attack_materials((select ids from mat where org = t.org));
    perform pg_temp.attack_monitoring((select ids from mon where org = t.org));
    perform pg_temp.attack_challenges((select ids from chal where org = t.org));
    perform pg_temp.attack_freemium((select ids from frm where org = t.org));
    perform pg_temp.attack_activities((select ids from act where org = t.org));
    if exists (select 1 from storage.objects where bucket_id = 'progress-photos'
                 and split_part(name, '/', 1) is distinct from public.current_org()::text) then
      raise exception 'FAIL: % sees another business''s progress photos', e;
    end if;
    if exists (select 1 from storage.objects where bucket_id = 'resources'
                 and split_part(name, '/', 1) is distinct from public.current_org()::text) then
      raise exception 'FAIL: % sees another business''s resource files', e;
    end if;
    reset role;
  end loop;
  -- Not staff@a.test: they are legitimately staff of beta too.
  foreach e in array array['owner@a.test', 'cust@a.test'] loop
    select * into t from target where org = 'beta';
    perform pg_temp.act_as(e);
    set local role authenticated;
    perform pg_temp.attack(t.profile, t.member, t.invite, t.org_id);
    perform pg_temp.attack_programs((select ids from prog where org = t.org));
    perform pg_temp.attack_cycle((select ids from cyc where org = t.org));
    perform pg_temp.attack_materials((select ids from mat where org = t.org));
    perform pg_temp.attack_monitoring((select ids from mon where org = t.org));
    perform pg_temp.attack_challenges((select ids from chal where org = t.org));
    perform pg_temp.attack_freemium((select ids from frm where org = t.org));
    perform pg_temp.attack_activities((select ids from act where org = t.org));
    if exists (select 1 from storage.objects where bucket_id = 'progress-photos'
                 and split_part(name, '/', 1) is distinct from public.current_org()::text) then
      raise exception 'FAIL: % sees another business''s progress photos', e;
    end if;
    if exists (select 1 from storage.objects where bucket_id = 'resources'
                 and split_part(name, '/', 1) is distinct from public.current_org()::text) then
      raise exception 'FAIL: % sees another business''s resource files', e;
    end if;
    reset role;
  end loop;
end $$;

select pg_temp.check((select d from before where org = 'alpha') = pg_temp.digest(pg_temp.org('alpha')),
  'beta''s owner, staff, customer and pending member changed nothing in alpha');
select pg_temp.check((select d from before where org = 'beta') = pg_temp.digest(pg_temp.org('beta')),
  'alpha''s owner and customer changed nothing in beta');
select pg_temp.check(not exists (select 1 from storage.objects where bucket_id = 'org-assets'),
  'nobody uploaded into another business''s logo folder');
select pg_temp.check((select array_agg(name order by name) from storage.objects where bucket_id = 'resources')
                   = (select array_agg(name order by name) from objects_before),
  'nobody planted, renamed or deleted a file in another business''s resource folder');
select pg_temp.check((select array_agg(name order by name) from storage.objects where bucket_id = 'progress-photos')
                   = (select array_agg(name order by name) from photos_before),
  'nobody planted, renamed or deleted a progress photo of another business');

-- Positive control: the same attack by the victim's own owner does change things (the attack isn't a no-op).
-- Rolled back, so later test files keep the fixture.
begin;
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.attack_programs((select ids from prog where org = 'alpha'));
reset role;
select pg_temp.check((select count(*) from public.set_logs where session_id = (select (ids->>'session')::uuid from prog where org = 'alpha')
                         and reps = 99) = 1, 'positive control: alpha''s own client can log a set through the same calls');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.attack_cycle((select ids from cyc where org = 'alpha'));
reset role;
select pg_temp.check(not exists (select 1 from public.cycle_guidance where id = (select (ids->>'guidance')::uuid from cyc where org = 'alpha')),
  'positive control: alpha''s own owner can edit and delete guidance through the same calls');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.attack_materials((select ids from mat where org = 'alpha'));
reset role;
select pg_temp.check(not exists (select 1 from public.resources where id = (select (ids->>'resource')::uuid from mat where org = 'alpha'))
                 and not exists (select 1 from storage.objects where name = (select ids->>'object' from mat where org = 'alpha')),
  'positive control: alpha''s own owner can delete the resource and its file through the same calls');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.attack_monitoring((select ids from mon where org = 'alpha'));
reset role;
select pg_temp.check(not exists (select 1 from public.goals where id = (select (ids->>'goal')::uuid from mon where org = 'alpha'))
                 and (select coach_reply = 'pwned' from public.check_ins where id = (select (ids->>'check_in')::uuid from mon where org = 'alpha')),
  'positive control: alpha''s own owner can delete the goal and reply to the check-in through the same calls');
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.attack_challenges((select ids from chal where org = 'alpha'));
reset role;
select pg_temp.check(not exists (select 1 from public.challenge_participants where id = (select (ids->>'participant')::uuid from chal where org = 'alpha')),
  'positive control: alpha''s own client can leave the challenge through the same calls');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.attack_challenges((select ids from chal where org = 'alpha'));
reset role;
select pg_temp.check(not exists (select 1 from public.challenges where id = (select (ids->>'challenge')::uuid from chal where org = 'alpha')),
  'positive control: alpha''s own owner can edit and delete the challenge through the same calls');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.attack_freemium((select ids from frm where org = 'alpha'));
reset role;
select pg_temp.check(not exists (select 1 from public.client_entitlements where id = (select (ids->>'entitlement')::uuid from frm where org = 'alpha'))
                 and exists (select 1 from public.client_entitlements where org_id = pg_temp.org('alpha') and feature = 'library' and expires_at is null),
  'positive control: alpha''s own owner can comp and end comps through the same calls');
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.attack_activities((select ids from act where org = 'alpha'));
reset role;
select pg_temp.check(not exists (select 1 from public.activities where id = (select (ids->>'activity')::uuid from act where org = 'alpha'))
                 and not exists (select 1 from public.activity_routes where id = (select (ids->>'route')::uuid from act where org = 'alpha')),
  'positive control: alpha''s own client can delete the activity and its route through the same calls');
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((public.clear_health_days() ->> 'deleted')::int = 1, 'positive control: alpha''s own client clears their health day');
reset role;
select pg_temp.check(not exists (select 1 from public.health_days where id = (select (ids->>'health_day')::uuid from act where org = 'alpha'))
                 and exists (select 1 from public.health_days where id = (select (ids->>'health_day')::uuid from act where org = 'beta')),
  'and only theirs');
select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.attack((select profile from target where org = 'alpha'), (select member from target where org = 'alpha'),
                      (select invite from target where org = 'alpha'), (select org_id from target where org = 'alpha'));
reset role;
select pg_temp.check((select d from before where org = 'alpha') <> pg_temp.digest(pg_temp.org('alpha')),
  'positive control: alpha''s own owner can make those changes');
rollback;

-- Later files start with the paywall off and no comps.
update public.organizations set paywall = false where paywall;
delete from public.client_entitlements where source = 'comp';
-- …and no activities or sharing switches.
delete from public.activities where org_id is not null;
delete from public.activity_settings where org_id is not null;
delete from public.health_days where org_id is not null;
delete from public.milestones where org_id is not null;
delete from public.client_avatars where org_id is not null;

\echo 'ALL CROSS-ORG CHECKS PASSED'
