-- Phase 2 (Programs): exercise library, programs → workouts → exercise entries, assignment to clients, logging.
--
--  * The team (owner + staff) builds the library and programs with direct table writes (RLS: is_team()); column
--    checks hold the limits. List columns also check array_ndims: PostgREST turns [["a"]] into a 2-D text[].
--  * A client reads only what their assignments reach: the assigned programs, their workouts and entries, and the
--    exercises those entries (or their own logs) use. Nobody writes assignments, sessions or logs directly:
--    assign_program (team), start_workout / log_set / finish_workout (the client, own rows only, server stamps).
--  * Logs outlive plan edits: a session keeps the workout's name, a set keeps its exercise; deleting a workout or
--    an entry only nulls the link (`on delete set null (col)`). Exercises in use can't be deleted: archive them.
--  * Loads are kg (numeric 0.1); reps and seconds are integers. One active assignment per client.

create table public.exercises (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  name        text not null check (length(trim(name)) between 2 and 80),
  muscles     text[] not null default '{}' check (coalesce(array_ndims(muscles), 1) = 1 and muscles <@ array[
                'chest', 'back', 'shoulders', 'biceps', 'triceps', 'core', 'glutes', 'quads', 'hamstrings',
                'calves', 'full_body', 'cardio']::text[]),
  equipment   text[] not null default '{}' check (coalesce(array_ndims(equipment), 1) = 1 and equipment <@ array[
                'none', 'dumbbell', 'barbell', 'kettlebell', 'machine', 'cable', 'band', 'bench', 'pullup_bar',
                'cardio_machine', 'other']::text[]),
  measure     text not null default 'reps' check (measure in ('reps', 'time')),
  cues        text check (length(cues) <= 600),
  video_url   text check (video_url ~ '^https://[^\s]+$' and length(video_url) <= 500),
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);
call public.make_tenant_table('public.exercises');
create unique index exercises_name_key on public.exercises (org_id, lower(trim(name)));

create table public.programs (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  name         text not null check (length(trim(name)) between 2 and 80),
  description  text check (length(description) <= 1000),
  weeks        smallint check (weeks between 1 and 52),
  archived     boolean not null default false,
  created_at   timestamptz not null default now()
);
call public.make_tenant_table('public.programs');

create table public.workouts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  program_id  uuid not null,
  name        text not null check (length(trim(name)) between 1 and 60),
  position    smallint not null default 0 check (position between 0 and 100),
  notes       text check (length(notes) <= 500),
  created_at  timestamptz not null default now(),
  foreign key (org_id, program_id) references public.programs (org_id, id) on delete cascade
);
call public.make_tenant_table('public.workouts');
create index workouts_program_idx on public.workouts (program_id, position);

create table public.workout_exercises (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  workout_id    uuid not null,
  exercise_id   uuid not null,
  position      smallint not null default 0 check (position between 0 and 100),
  sets          smallint not null default 3 check (sets between 1 and 10),
  reps          smallint check (reps between 1 and 100),
  reps_max      smallint check (reps_max between 1 and 100 and reps_max > reps),
  seconds       smallint check (seconds between 5 and 3600),
  effort        text check (effort in ('easy', 'moderate', 'hard', 'max')),
  load_kg       numeric(5, 1) check (load_kg between 0 and 999.9),
  rest_seconds  smallint check (rest_seconds in (0, 30, 45, 60, 90, 120, 180, 240, 300)),
  notes         text check (length(notes) <= 300),
  created_at    timestamptz not null default now(),
  check (num_nonnulls(reps, seconds) = 1),
  check (reps_max is null or reps is not null),
  foreign key (org_id, workout_id) references public.workouts (org_id, id) on delete cascade,
  foreign key (org_id, exercise_id) references public.exercises (org_id, id)
);
call public.make_tenant_table('public.workout_exercises');
create index workout_exercises_workout_idx on public.workout_exercises (workout_id, position);
create index workout_exercises_exercise_idx on public.workout_exercises (exercise_id);

create table public.program_assignments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  program_id  uuid not null,
  user_id     uuid not null,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  foreign key (org_id, program_id) references public.programs (org_id, id) on delete cascade,
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.program_assignments');
create unique index program_assignments_active_key on public.program_assignments (org_id, user_id) where ended_at is null;
create index program_assignments_program_idx on public.program_assignments (program_id);

create table public.workout_sessions (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  user_id       uuid not null,
  workout_id    uuid,
  workout_name  text not null,
  started_at    timestamptz not null default now(),
  completed_at  timestamptz,
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade,
  foreign key (org_id, workout_id) references public.workouts (org_id, id) on delete set null (workout_id)
);
call public.make_tenant_table('public.workout_sessions');
create index workout_sessions_user_idx on public.workout_sessions (org_id, user_id, started_at desc);
create index workout_sessions_workout_idx on public.workout_sessions (workout_id);

create table public.set_logs (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations (id) on delete cascade,
  session_id           uuid not null,
  workout_exercise_id  uuid,
  exercise_id          uuid not null,
  set_no               smallint not null check (set_no between 1 and 20),
  reps                 smallint check (reps between 0 and 500),
  seconds              integer check (seconds between 0 and 36000),
  load_kg              numeric(5, 1) check (load_kg between 0 and 999.9),
  done                 boolean not null default false,
  logged_at            timestamptz not null default now(),
  unique (session_id, workout_exercise_id, set_no),
  foreign key (org_id, session_id) references public.workout_sessions (org_id, id) on delete cascade,
  foreign key (org_id, workout_exercise_id) references public.workout_exercises (org_id, id)
    on delete set null (workout_exercise_id),
  foreign key (org_id, exercise_id) references public.exercises (org_id, id)
);
call public.make_tenant_table('public.set_logs');
create index set_logs_entry_idx on public.set_logs (workout_exercise_id);
create index set_logs_exercise_idx on public.set_logs (exercise_id);

-- ───────────────────────── Policies ─────────────────────────

create policy team_all on public.exercises for all to authenticated using (public.is_team()) with check (public.is_team());
create policy team_all on public.programs for all to authenticated using (public.is_team()) with check (public.is_team());
create policy team_all on public.workouts for all to authenticated using (public.is_team()) with check (public.is_team());
create policy team_all on public.workout_exercises for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy team_read on public.program_assignments for select to authenticated using (public.is_team());
create policy team_read on public.workout_sessions for select to authenticated using (public.is_team());
create policy team_read on public.set_logs for select to authenticated using (public.is_team());

-- The client's reach, each step through the previous table's own RLS (no cycles).
create policy self_read on public.program_assignments for select to authenticated using (user_id = auth.uid());
create policy client_read on public.programs for select to authenticated
  using (id in (select a.program_id from public.program_assignments a where a.user_id = auth.uid()));
create policy client_read on public.workouts for select to authenticated
  using (program_id in (select a.program_id from public.program_assignments a where a.user_id = auth.uid()));
create policy client_read on public.workout_exercises for select to authenticated
  using (workout_id in (select w.id from public.workouts w));
create policy self_read on public.workout_sessions for select to authenticated using (user_id = auth.uid());
create policy self_read on public.set_logs for select to authenticated
  using (session_id in (select s.id from public.workout_sessions s where s.user_id = auth.uid()));
create policy client_read on public.exercises for select to authenticated
  using (id in (select e.exercise_id from public.workout_exercises e)
         or id in (select l.exercise_id from public.set_logs l));

revoke insert, update, delete on public.program_assignments, public.workout_sessions, public.set_logs
  from anon, authenticated;

-- ───────────────────────── RPCs ─────────────────────────

-- The team gives a client (a `customer` member) a program; the client's previous active one ends now.
-- p_program null just ends the current one. Refusals: not_team, not_client, not_found, archived.
create function public.assign_program(p_client uuid, p_program uuid) returns jsonb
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
                  where org_id = public.current_org() and user_id = p_client and role = 'customer') then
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
alter function public.assign_program(uuid, uuid) owner to app_definer;

-- The client starts (or resumes, if still open) a workout of their active program.
-- Refusals: not_client, not_assigned.
create function public.start_workout(p_workout uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_id   uuid;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  select w.name into v_name from public.workouts w
    join public.program_assignments a on a.program_id = w.program_id
   where w.id = p_workout and a.user_id = auth.uid() and a.ended_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_assigned');
  end if;
  select id into v_id from public.workout_sessions
   where user_id = auth.uid() and workout_id = p_workout and completed_at is null
   order by started_at desc limit 1;
  if found then
    return jsonb_build_object('ok', true, 'session_id', v_id, 'resumed', true);
  end if;
  insert into public.workout_sessions (user_id, workout_id, workout_name)
  values (auth.uid(), p_workout, v_name) returning id into v_id;
  return jsonb_build_object('ok', true, 'session_id', v_id, 'resumed', false);
end $$;
alter function public.start_workout(uuid) owner to app_definer;

-- The client records one set of an entry in their open session (a second call for the same set replaces it).
-- Refusals: not_found, finished, invalid (+ field).
create function public.log_set(p_session uuid, p_entry uuid, p_set_no integer, p_reps integer,
                               p_load_kg numeric, p_seconds integer, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_workout   uuid;
  v_done_at   timestamptz;
  v_exercise  uuid;
  v_field     text;
begin
  select workout_id, completed_at into v_workout, v_done_at from public.workout_sessions
   where id = p_session and user_id = auth.uid();
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_done_at is not null then return jsonb_build_object('ok', false, 'reason', 'finished'); end if;
  select exercise_id into v_exercise from public.workout_exercises where id = p_entry and workout_id = v_workout;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;

  begin
    insert into public.set_logs as l (session_id, workout_exercise_id, exercise_id, set_no, reps, load_kg, seconds, done)
    values (p_session, p_entry, v_exercise, p_set_no, p_reps, p_load_kg, p_seconds, coalesce(p_done, false))
    on conflict (session_id, workout_exercise_id, set_no) do update set
      reps = excluded.reps, load_kg = excluded.load_kg, seconds = excluded.seconds, done = excluded.done,
      logged_at = now()
    where l.session_id = excluded.session_id and l.workout_exercise_id = excluded.workout_exercise_id
      and l.set_no = excluded.set_no;
  exception when check_violation or numeric_value_out_of_range then
    get stacked diagnostics v_field = constraint_name;
    return jsonb_build_object('ok', false, 'reason', 'invalid',
                              'field', coalesce(nullif(regexp_replace(v_field, '^set_logs_(.*)_check$', '\1'), ''), 'set'));
  end;
  return jsonb_build_object('ok', true);
end $$;
alter function public.log_set(uuid, uuid, integer, integer, numeric, integer, boolean) owner to app_definer;

-- The client closes their session (server-stamped). Refusals: not_found, finished, nothing_logged.
create function public.finish_workout(p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_done_at timestamptz;
begin
  select completed_at into v_done_at from public.workout_sessions where id = p_session and user_id = auth.uid();
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_done_at is not null then return jsonb_build_object('ok', false, 'reason', 'finished'); end if;
  if not exists (select 1 from public.set_logs where session_id = p_session and done) then
    return jsonb_build_object('ok', false, 'reason', 'nothing_logged');
  end if;
  update public.workout_sessions set completed_at = now() where id = p_session and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
alter function public.finish_workout(uuid) owner to app_definer;

-- The owner adds a starter library to the current business; names already there are skipped.
create function public.seed_exercises() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_added integer;
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  insert into public.exercises (name, muscles, equipment, measure, cues)
  select s.name, s.muscles, s.equipment, s.measure, s.cues from (values
    ('Back squat', '{quads,glutes,hamstrings}'::text[], '{barbell}'::text[], 'reps', 'Brace, sit between the hips, knees track the toes, drive up through the whole foot.'),
    ('Goblet squat', '{quads,glutes,core}', '{dumbbell,kettlebell}', 'reps', 'Weight at the chest, elbows inside the knees, chest tall.'),
    ('Bodyweight squat', '{quads,glutes}', '{none}', 'reps', 'Arms forward for balance, hips back and down, full foot on the floor.'),
    ('Romanian deadlift', '{hamstrings,glutes,back}', '{barbell,dumbbell}', 'reps', 'Soft knees, push the hips back, bar close to the legs, flat back.'),
    ('Deadlift', '{hamstrings,glutes,back}', '{barbell}', 'reps', 'Bar over mid-foot, lats tight, push the floor away, stand tall.'),
    ('Hip thrust', '{glutes,hamstrings}', '{barbell,bench}', 'reps', 'Upper back on the bench, chin tucked, squeeze the glutes at the top.'),
    ('Glute bridge', '{glutes,hamstrings}', '{none}', 'reps', 'Heels close, ribs down, lift until hips and shoulders line up.'),
    ('Walking lunge', '{quads,glutes}', '{none,dumbbell}', 'reps', 'Long step, back knee towards the floor, front knee over the foot.'),
    ('Bulgarian split squat', '{quads,glutes}', '{dumbbell,bench}', 'reps', 'Rear foot on the bench, drop straight down, torso slightly forward.'),
    ('Step-up', '{quads,glutes}', '{bench,dumbbell}', 'reps', 'Whole foot on the box, drive through the heel, control the way down.'),
    ('Leg press', '{quads,glutes}', '{machine}', 'reps', 'Lower back stays on the pad, knees in line with the toes.'),
    ('Leg curl', '{hamstrings}', '{machine}', 'reps', 'Hips down, curl smoothly, slow on the way back.'),
    ('Calf raise', '{calves}', '{none,dumbbell,machine}', 'reps', 'Full stretch at the bottom, pause at the top.'),
    ('Push-up', '{chest,triceps,shoulders}', '{none}', 'reps', 'Hands under the shoulders, body in one line, chest to the floor.'),
    ('Bench press', '{chest,triceps,shoulders}', '{barbell,bench}', 'reps', 'Shoulder blades back and down, bar to the lower chest, feet planted.'),
    ('Dumbbell bench press', '{chest,triceps,shoulders}', '{dumbbell,bench}', 'reps', 'Elbows about 45 degrees, press up and slightly in.'),
    ('Overhead press', '{shoulders,triceps}', '{barbell,dumbbell}', 'reps', 'Squeeze the glutes, ribs down, press up and slightly back.'),
    ('Lateral raise', '{shoulders}', '{dumbbell,cable}', 'reps', 'Lead with the elbows, stop at shoulder height, no swinging.'),
    ('Pull-up', '{back,biceps}', '{pullup_bar}', 'reps', 'Start from a dead hang, chest to the bar, control the way down.'),
    ('Lat pulldown', '{back,biceps}', '{machine,cable}', 'reps', 'Pull the bar to the upper chest, elbows down and back.'),
    ('Seated cable row', '{back,biceps}', '{cable}', 'reps', 'Chest tall, pull to the belly, squeeze the shoulder blades.'),
    ('One-arm dumbbell row', '{back,biceps}', '{dumbbell,bench}', 'reps', 'Flat back, pull the elbow to the hip.'),
    ('Band pull-apart', '{shoulders,back}', '{band}', 'reps', 'Arms straight, pull the band to the chest, squeeze the shoulder blades.'),
    ('Biceps curl', '{biceps}', '{dumbbell,barbell,cable}', 'reps', 'Elbows pinned to the sides, no swinging.'),
    ('Triceps pushdown', '{triceps}', '{cable,band}', 'reps', 'Elbows by the sides, lock out at the bottom.'),
    ('Plank', '{core}', '{none}', 'time', 'Elbows under the shoulders, squeeze glutes and abs, breathe.'),
    ('Side plank', '{core}', '{none}', 'time', 'Hips high, body in one line, elbow under the shoulder.'),
    ('Dead bug', '{core}', '{none}', 'reps', 'Lower back pressed down, opposite arm and leg reach slowly.'),
    ('Kettlebell swing', '{glutes,hamstrings,full_body}', '{kettlebell}', 'reps', 'Hinge, snap the hips, the bell floats to chest height.'),
    ('Farmer carry', '{full_body,core}', '{dumbbell,kettlebell}', 'time', 'Tall posture, shoulders down, short quick steps.'),
    ('Burpee', '{full_body,cardio}', '{none}', 'reps', 'Chest to the floor, jump the feet in, jump up with a clap overhead.'),
    ('Rowing machine', '{cardio,full_body}', '{cardio_machine}', 'time', 'Legs, then body, then arms; reverse on the way back.'),
    ('Bike', '{cardio}', '{cardio_machine}', 'time', 'Steady cadence, seat at hip height.'),
    ('Brisk walk or jog', '{cardio}', '{none}', 'time', 'Conversational pace unless the session says otherwise.')
  ) as s(name, muscles, equipment, measure, cues)
  on conflict (org_id, lower(trim(name))) do nothing;
  get diagnostics v_added = row_count;
  return jsonb_build_object('ok', true, 'added', v_added);
end $$;
alter function public.seed_exercises() owner to app_definer;

revoke execute on function public.assign_program(uuid, uuid), public.start_workout(uuid),
  public.log_set(uuid, uuid, integer, integer, numeric, integer, boolean), public.finish_workout(uuid),
  public.seed_exercises() from public, anon;
grant execute on function public.assign_program(uuid, uuid), public.start_workout(uuid),
  public.log_set(uuid, uuid, integer, integer, numeric, integer, boolean), public.finish_workout(uuid),
  public.seed_exercises() to authenticated;
