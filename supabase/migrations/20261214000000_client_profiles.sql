-- Phase 1 (Foundation): a client's intake answers, filled in by the client after joining (onboarding).
--
--  * Replaces the starter's example `items` table (20260101000600 stays: it is applied live; this drops it).
--  * One row per client membership: (org_id, user_id) → org_members, so a row can't name someone outside the
--    business, and removing the client (or deleting their account) deletes their health answers with them.
--  * The team (owner + staff) reads every client's answers; a client reads only their own. Nobody writes the
--    table directly: save_client_profile() writes the caller's own row, one field list, with server stamps.
--  * Measurements are stored metric (cm, kg); `units` is only how the client wants them shown.
--  * PAR-Q style screen: seven yes/no questions; any yes sets parq_flag (the coach follows up before training).

drop function public.set_item_status(uuid, public.item_status);
drop table public.items;
drop type public.item_status;

create table public.client_profiles (
  id                     uuid primary key default gen_random_uuid(),
  org_id                 uuid not null references public.organizations (id) on delete cascade,
  user_id                uuid not null,
  goals                  text[] not null default '{}' check (cardinality(goals) <= 8 and goals <@ array[
                           'lose_fat', 'build_muscle', 'get_stronger', 'endurance', 'mobility', 'general_health',
                           'sport', 'rehab', 'confidence']::text[]),
  goal_note              text check (length(goal_note) <= 500),
  experience             text check (experience in ('new', 'beginner', 'intermediate', 'advanced')),
  activity_level         text check (activity_level in ('sedentary', 'light', 'moderate', 'very_active')),
  sex                    text check (sex in ('female', 'male', 'other', 'unsaid')),
  birth_year             smallint check (birth_year between 1900 and 2100),
  units                  text not null default 'metric' check (units in ('metric', 'imperial')),
  height_cm              numeric(4, 1) check (height_cm between 100 and 250),
  weight_kg              numeric(4, 1) check (weight_kg between 25 and 350),
  body_fat_pct           numeric(3, 1) check (body_fat_pct between 2 and 70),
  injury_areas           text[] not null default '{}' check (injury_areas <@ array[
                           'neck', 'shoulder', 'elbow_wrist', 'upper_back', 'lower_back', 'hip', 'knee',
                           'ankle_foot', 'other']::text[]),
  health_notes           text check (length(health_notes) <= 1000),
  parq_heart             boolean,  -- told by a doctor of a heart condition / high blood pressure
  parq_chest_pain        boolean,  -- chest pain at rest, in daily activity or when active
  parq_dizziness         boolean,  -- loses balance from dizziness or lost consciousness in the last year
  parq_chronic           boolean,  -- another diagnosed chronic condition (besides heart / blood pressure)
  parq_medication        boolean,  -- takes prescribed medication for a chronic condition
  parq_bone_joint        boolean,  -- bone, joint or soft-tissue problem made worse by activity
  parq_supervision       boolean,  -- told by a doctor to exercise only under medical supervision
  parq_flag              boolean generated always as (
                           coalesce(parq_heart or parq_chest_pain or parq_dizziness or parq_chronic
                                    or parq_medication or parq_bone_joint or parq_supervision, false)) stored,
  days_per_week          smallint check (days_per_week between 1 and 7),
  session_minutes        smallint check (session_minutes in (20, 30, 45, 60, 90)),
  available_days         text[] not null default '{}' check (available_days <@ array[
                           'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']::text[]),
  preferred_times        text[] not null default '{}' check (preferred_times <@ array[
                           'early', 'morning', 'midday', 'afternoon', 'evening']::text[]),
  locations              text[] not null default '{}' check (locations <@ array[
                           'gym', 'home', 'outdoors', 'online']::text[]),
  submitted_at           timestamptz,  -- onboarding finished; null = still in progress
  updated_at             timestamptz not null default now(),
  created_at             timestamptz not null default now(),
  unique (org_id, user_id),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.client_profiles');

create policy team_read on public.client_profiles for select to authenticated using (public.is_team());
create policy self_read on public.client_profiles for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.client_profiles from anon, authenticated;

-- The caller (a client of the current business) saves their own answers. p_answers holds every field (a missing
-- key clears it), so the form always sends its whole state. p_submit finishes onboarding; once finished, later
-- edits must stay complete. Refusals: not_client, unknown_field, invalid (+ field), incomplete (+ missing).
create function public.save_client_profile(p_answers jsonb, p_submit boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_keys    constant text[] := array['goals', 'goal_note', 'experience', 'activity_level', 'sex', 'birth_year',
              'units', 'height_cm', 'weight_kg', 'body_fat_pct', 'injury_areas', 'health_notes',
              'parq_heart', 'parq_chest_pain', 'parq_dizziness', 'parq_chronic', 'parq_medication',
              'parq_bone_joint', 'parq_supervision', 'days_per_week', 'session_minutes', 'available_days',
              'preferred_times', 'locations'];
  v_unknown text;
  v_year    int := extract(year from now())::int;
  v_done    timestamptz;
  v_row     public.client_profiles;
  v_missing text[];
  v_field   text;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'answers');
  end if;
  select k into v_unknown from jsonb_object_keys(p_answers) k where k <> all (v_keys) limit 1;
  if v_unknown is not null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_field', 'field', v_unknown);
  end if;

  begin
    -- Casts each key to its column's type; the column checks run on insert below.
    v_row := jsonb_populate_record(null::public.client_profiles, p_answers);
  exception when invalid_text_representation or numeric_value_out_of_range or datatype_mismatch
                 or invalid_parameter_value or array_subscript_error then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'answers');
  end;
  if greatest(array_ndims(v_row.goals), array_ndims(v_row.injury_areas), array_ndims(v_row.available_days),
              array_ndims(v_row.preferred_times), array_ndims(v_row.locations)) > 1 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'answers');
  end if;
  if v_row.birth_year is not null and v_row.birth_year not between v_year - 100 and v_year - 13 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'birth_year');
  end if;

  select submitted_at into v_done from public.client_profiles
   where org_id = public.current_org() and user_id = auth.uid();
  if p_submit or v_done is not null then
    v_missing := array_remove(array[
      case when cardinality(coalesce(v_row.goals, '{}')) = 0 then 'goals' end,
      case when v_row.experience is null then 'experience' end,
      case when v_row.activity_level is null then 'activity_level' end,
      case when v_row.parq_heart is null or v_row.parq_chest_pain is null or v_row.parq_dizziness is null
                or v_row.parq_chronic is null or v_row.parq_medication is null or v_row.parq_bone_joint is null
                or v_row.parq_supervision is null then 'parq' end,
      case when v_row.days_per_week is null then 'days_per_week' end], null);
    if cardinality(v_missing) > 0 then
      return jsonb_build_object('ok', false, 'reason', 'incomplete', 'missing', to_jsonb(v_missing));
    end if;
  end if;

  begin
    insert into public.client_profiles as c (
      org_id, user_id, goals, goal_note, experience, activity_level, sex, birth_year, units, height_cm, weight_kg,
      body_fat_pct, injury_areas, health_notes, parq_heart, parq_chest_pain, parq_dizziness, parq_chronic,
      parq_medication, parq_bone_joint, parq_supervision, days_per_week, session_minutes, available_days,
      preferred_times, locations, submitted_at)
    values (
      public.current_org(), auth.uid(),
      coalesce((select array_agg(distinct x order by x) from unnest(v_row.goals) x), '{}'),
      nullif(trim(v_row.goal_note), ''), v_row.experience, v_row.activity_level, v_row.sex, v_row.birth_year,
      coalesce(v_row.units, 'metric'), v_row.height_cm, v_row.weight_kg, v_row.body_fat_pct,
      coalesce((select array_agg(distinct x order by x) from unnest(v_row.injury_areas) x), '{}'),
      nullif(trim(v_row.health_notes), ''), v_row.parq_heart, v_row.parq_chest_pain, v_row.parq_dizziness,
      v_row.parq_chronic, v_row.parq_medication, v_row.parq_bone_joint, v_row.parq_supervision,
      v_row.days_per_week, v_row.session_minutes,
      coalesce((select array_agg(distinct x) from unnest(v_row.available_days) x), '{}'),
      coalesce((select array_agg(distinct x) from unnest(v_row.preferred_times) x), '{}'),
      coalesce((select array_agg(distinct x order by x) from unnest(v_row.locations) x), '{}'),
      case when p_submit then now() end)
    on conflict (org_id, user_id) do update set
      goals = excluded.goals, goal_note = excluded.goal_note, experience = excluded.experience,
      activity_level = excluded.activity_level, sex = excluded.sex, birth_year = excluded.birth_year,
      units = excluded.units, height_cm = excluded.height_cm, weight_kg = excluded.weight_kg,
      body_fat_pct = excluded.body_fat_pct, injury_areas = excluded.injury_areas,
      health_notes = excluded.health_notes, parq_heart = excluded.parq_heart,
      parq_chest_pain = excluded.parq_chest_pain, parq_dizziness = excluded.parq_dizziness,
      parq_chronic = excluded.parq_chronic, parq_medication = excluded.parq_medication,
      parq_bone_joint = excluded.parq_bone_joint, parq_supervision = excluded.parq_supervision,
      days_per_week = excluded.days_per_week, session_minutes = excluded.session_minutes,
      available_days = excluded.available_days, preferred_times = excluded.preferred_times,
      locations = excluded.locations,
      submitted_at = coalesce(c.submitted_at, excluded.submitted_at), updated_at = now()
    where c.org_id = excluded.org_id and c.user_id = excluded.user_id;
  exception when check_violation then
    get stacked diagnostics v_field = constraint_name;
    return jsonb_build_object('ok', false, 'reason', 'invalid',
                              'field', regexp_replace(v_field, '^client_profiles_(.*)_check$', '\1'));
  end;
  return jsonb_build_object('ok', true);
end $$;
alter function public.save_client_profile(jsonb, boolean) owner to app_definer;

revoke execute on function public.save_client_profile(jsonb, boolean) from public, anon;
grant  execute on function public.save_client_profile(jsonb, boolean) to authenticated;
