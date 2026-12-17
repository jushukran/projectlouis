-- Demo data for beta testing: 9 clients, 1 pending sign-up and 1 trainer, with about 8 weeks of history.
-- Run in the SQL Editor (as postgres) on a project with exactly one business. Demo accounts use @demo.embody.test
-- (undeliverable, no password: nobody can sign in as them). Undo with supabase/demo/clean.sql.
drop table if exists demo_people, demo_plan, demo_routes;
create temp table demo_people (
  key text, name text, role text, goals text[], exp text, prog int, adh numeric, kg numeric, trend numeric,
  weeks int, lapsed boolean, onboarded boolean, id uuid, joined timestamptz
);
insert into demo_people (key, name, role, goals, exp, prog, adh, kg, trend, weeks, lapsed, onboarded) values
  ('amara', 'Amara Njeri',   'customer', '{lose_fat,confidence}',      'beginner',     1, 0.85, 78, -0.4,  8, false, true),
  ('zoe',   'Zoe Kamau',     'customer', '{build_muscle,get_stronger}', 'intermediate', 1, 0.95, 61,  0.1,  8, false, true),
  ('lena',  'Lena Brooks',   'customer', '{endurance,general_health}', 'intermediate', 2, 0.70, 64, -0.1,  7, false, true),
  ('priya', 'Priya Shah',    'customer', '{mobility,rehab}',           'new',          1, 0.50, 69, -0.1,  6, false, true),
  ('sofia', 'Sofia Rossi',   'customer', '{lose_fat,general_health}',  'beginner',     1, 0.80, 84, -0.5,  7, true,  true),
  ('hana',  'Hana Otieno',   'customer', '{get_stronger,sport}',       'advanced',     1, 0.90, 66,  0,    6, false, true),
  ('maya',  'Maya Chen',     'customer', '{endurance}',                'intermediate', 2, 0.90, 57, -0.1,  8, false, true),
  ('ivy',   'Ivy Mwangi',    'customer', '{build_muscle}',             'beginner',     1, 0.60, 59,  0.15, 4, false, true),
  ('grace', 'Grace Wanjiru', 'customer', '{general_health}',           'new',          0, 0,    72,  0,    1, false, false),
  ('nia',   'Nia Adeyemi',   'pending',  null, null, 0, 0, null, null, 0, false, false),
  ('tasha', 'Tasha Coleman', 'staff',    null, null, 0, 0, null, null, 8, false, false);

create temp table demo_plan (
  prog int, wpos int, wname text, epos int, ex text, sets int, reps int, reps_max int, secs int, load numeric, rest int
);
insert into demo_plan values
  (1, 0, 'Lower body A', 0, 'Back squat', 4, 8, null, null, 40, 90),
  (1, 0, 'Lower body A', 1, 'Romanian deadlift', 3, 10, null, null, 30, 90),
  (1, 0, 'Lower body A', 2, 'Hip thrust', 3, 10, null, null, 50, 90),
  (1, 0, 'Lower body A', 3, 'Walking lunge', 3, 12, null, null, null, 60),
  (1, 0, 'Lower body A', 4, 'Plank', 3, null, null, 40, null, 45),
  (1, 1, 'Upper body', 0, 'Dumbbell bench press', 3, 10, null, null, 12, 90),
  (1, 1, 'Upper body', 1, 'One-arm dumbbell row', 3, 10, null, null, 14, 60),
  (1, 1, 'Upper body', 2, 'Overhead press', 3, 8, null, null, 10, 90),
  (1, 1, 'Upper body', 3, 'Lat pulldown', 3, 10, 12, null, 35, 60),
  (1, 1, 'Upper body', 4, 'Biceps curl', 3, 12, null, null, 8, 45),
  (1, 2, 'Glutes & core', 0, 'Hip thrust', 4, 8, null, null, 60, 120),
  (1, 2, 'Glutes & core', 1, 'Bulgarian split squat', 3, 10, null, null, 10, 90),
  (1, 2, 'Glutes & core', 2, 'Glute bridge', 3, 15, null, null, null, 45),
  (1, 2, 'Glutes & core', 3, 'Dead bug', 3, 10, null, null, null, 30),
  (1, 2, 'Glutes & core', 4, 'Side plank', 3, null, null, 30, null, 30),
  (2, 0, 'Strength for runners', 0, 'Goblet squat', 3, 12, null, null, 16, 60),
  (2, 0, 'Strength for runners', 1, 'Step-up', 3, 10, null, null, 8, 60),
  (2, 0, 'Strength for runners', 2, 'Calf raise', 3, 15, null, null, null, 45),
  (2, 0, 'Strength for runners', 3, 'Side plank', 3, null, null, 30, null, 30),
  (2, 1, 'Full body circuit', 0, 'Kettlebell swing', 4, 15, null, null, 16, 60),
  (2, 1, 'Full body circuit', 1, 'Push-up', 3, 10, null, null, null, 60),
  (2, 1, 'Full body circuit', 2, 'Walking lunge', 3, 12, null, null, null, 60),
  (2, 1, 'Full body circuit', 3, 'Burpee', 3, 10, null, null, null, 60),
  (2, 1, 'Full body circuit', 4, 'Plank', 3, null, null, 45, null, 45);

-- Loop tracks (encoded polyline, metres), generated offline.
create temp table demo_routes (n serial, polyline text, metres int);
insert into demo_routes (polyline, metres) values
('g`kyHr`^mAoCoASwAc@aBo@wA^oA|@uAt@}@hBi@hCc@dCKtCGlC^bDJ~BHpBTlBj@hBOtAJvAYxAI~AFzAe@xBc@jCEdCCpCHpCL`Df@dCdAvAbAzAdA|A`B@zAIxAQrAk@pAqAfAi@|@uBv@oAp@kA`@}Bl@m@p@]p@e@v@_@x@a@~ADp@eA|Ac@nAaAxAkAlAcBb@aCRgCXkCImCWkCi@_C_AmB_AcBkAmA_Bk@y@cA{AIy@m@cAMu@]s@a@k@s@g@oAk@_Bw@s@y@qBcA{@',3439),
('g`kyHnb]iAw@mAgAuAeA{AaB}Ak@kA`AkBmAeA`B_B?iApAiAnAiB@]pDgApAShDq@nB]dCHtDs@|ABvCFrCLlCNdC\dCv@hCf@tBB~A\bBRzAa@pA\vAe@vAJtAY~ANtA_AtBVvA_@vBy@nC^|Ai@zCRpB}@hERbCEhDbAlAOrEhAhAL`EjAjA|@lBvAh@pAx@rAl@lA~@fBo@jAdA|Ac@xAi@vAqArAyBjAgAfAF~@uD~@]z@cAd@yD~@Fl@oAn@y@j@cAf@kA`@qAf@u@fAJ~@Of@aAv@e@nAIbBFz@w@dAu@`B_@xAs@v@{AdB}@t@iBr@oB`AmB~AkBh@gC@oC^mCDqC{@mCHoCeA_CQeCs@yBo@uBy@kBkBaAaB{@aAmAaBc@u@iAwA[iA_@kAUw@m@qAHg@{@uAb@e@{@e@aAw@OYqBw@Sk@eAe@_Cu@}@y@q@s@kD_AcBeAaB',5980),
('g`kyHja]kAy@qAiBkAh@_BeCwAO}Aa@aBQcAlBwAVoA|@mAbAcAzAw@nBoA~@}@dBBfESrCQjC_@tBXlDCbCSnBv@`DBrBNrBn@|BPdBj@hB@vA_@pAGxAx@tA}@|APtAHvAYbBo@vBFbBQrB_@hCi@zCChCAlC[vD~@rA?hD`@dCt@hBl@zBf@rClAbAbA|Av@dCzA^xAZbB[pAb@zAMzA}@vAgArAoAlAiBfAoA`AoAz@}Ax@sAt@gAn@{Aj@qAn@{@n@o@j@{@r@a@Z{At@[lAL|@Yb@kAv@m@vAElBDdAu@tAo@~Ao@dAoAf@kBjAyAfBsAJgChBgB^gCNmCRoCGoCOoCFqCw@cCUgCaBgBa@yBwAyAmAsA{A_Aw@uAgB_@k@uAsAa@gBDu@s@{@i@aBh@q@i@[wAuAr@i@u@a@kAu@SYiCg@aB}@Ao@{Ak@mD}@_AaA_@cAsA',5902),
('g`kyHf~[gAToAwEoAc@uA{AiAn@{AsAaBeBcBcAoAr@{AKcBUwA`@wAZoAbAy@dCiAjAgBAm@rCuAr@c@zCq@zBgAhAg@dCo@tBPpEiAdAx@pF}@pATnD_@nBP|CA`CpAbE}@hAz@~CIhB|@nCUzA\rBXlB?`BVbBrAnBk@nAdA~AFtAuArAAxAxAlAKvA]zAwAnBI`B[hBp@lAMhBEfBaAnC]bCRbBc@rC]tCJvBF~BAnCCvCe@jEZ`CExD^dCp@pBX|CbAtAb@tCb@`DjAjAz@vBvAl@rAt@hAxApBs@zAN|@|B~AE`Be@vA@~Au@tAS~AoBrAcApA_AjAYlAoAfAmBdAK~@sDz@gBv@eBdAp@t@sA^cF`Ab@^yCn@}@|@Hf@sAHwDvA~ADgDdATb@gAXyAz@I|Ar@z@[XwAnBr@`A]^sAtAK~@m@hAe@fCTnAo@`AeA`AgArBc@jAmAlAqAdA}A|AuAf@wBRaCbBaBHiCbBoBe@wCdB{B?qC\mC_@qC\qCGoCiBaCGiCg@cC}@yBFmC_@_CqAgBk@sBeAaBqAwAgCc@m@cB{Aw@wAs@eA_A}@aAeBOyASaAk@_BBc@oA_Aa@cBb@_AOa@iA}@S[uAiAP}@A_@wAm@k@g@aAo@q@y@?i@mAm@{@e@sBg@gCm@_Cy@s@{@o@y@uA}@eBcAi@cA}A',9293),
('g`kyHf~ZiAuDiAy@kAKuAcEoAOuAgAmAXkBuEgAtA{Ae@sAP}Aa@eBw@oAt@mBiAwAZcBCyAb@aAnBiBOcAhBa@|DmBKmAfAmAhAa@fDyAl@HrFoBBp@fHi@zBq@hBsAv@[lC?lDFlDX~De@jB[tBhA|EeAdAX~CXvC_@dBbBfEv@|CgA~@r@nCFpBJnBVpBlBtCgAbAQxAd@jBf@fB\bB|@dBo@nAPxAVvA|@vAwBtAXvAq@zAtAlAgAbBg@bBb@rAW`Bh@nAYfBq@rBSlB\rA}AzCq@hC]bCnAz@q@vCw@dDFtB?~BGjCRtBg@vDGzCQnDTbCFxC\`C@nDAxDZtCtAx@DbE^xCpA~@lAfAf@tCnBEn@hCzA`@NlF`CkAfAtAv@hCpBs@rAh@~ACz@nCnB}AlA~@vANtB{D~@rCvAS|AmArAKdBeGnAi@pAiBdAjClAeEhAcCdA]dAS`AwB~@iAl@oGx@cA`ATx@{@\mFt@i@p@w@|@?h@aBh@sAPiDtAbBn@o@TiCr@]DcD`BdBEwD|@AnA`@\sAz@SfB`AHyBfAEjAEJqBhAKhAUlChATgBvC|@ZaB^{AxBBtAi@TmBrCDrB]`@kBp@}Az@yAvC_@n@kB\uBbDq@m@aDvDw@\aCjAsBPiCj@cCx@aCq@yCpAaCIqCu@qCVkCEmCImCr@sCiAeCIkCKkCDoCcBqBo@{BLsCs@wBgAmBg@wB_Ds@{@eBe@oB_BeAu@_BgBu@_AqAi@aBuAw@gC@wAe@I{BkBGy@}@yCbA@gCmAU_BDsAA{@c@g@cAaCbB_@mA{@S[yAw@[w@Ww@U{AnAWeBMmCy@KiAr@MiDUoCyA|B?sGy@Os@u@c@wCo@cBs@yAkAfBe@yFaACu@gDeAl@{@eDeAMcAiC',13356),
('g`kyHpq]iAkAqAmAqAU}AiA{AQaBYyAZ_ArBwAj@eAtA{@lBY`D]jCa@~BFfDIdCG|Bf@zCUdBZzBd@vBh@lB@xAEvAXvAKtAAvAS~AI~AKfBa@zBg@nCQjCRpBk@bEn@bBRpCFpDl@~Bx@pBdAvAbAhBhBSrAl@xAAvA?xAg@vAcAnAuAhAgAbAw@`As@n@eDt@w@n@eA`@sB|@Bd@gAp@e@z@Qn@m@h@}@lAGjAUfAk@hAo@~Ai@bBs@dAwAhAaBdAkBr@{BRkCEoCXkCZqCg@kCa@gCm@}BuAcBs@mBaBcAgAiAkB]w@eAeBAs@w@eAUaAQaAIg@y@w@Qa@mAs@Yk@_Aa@sCu@cAu@sB}@_BeAiA',4636);

do $$
declare
  v_org    uuid;
  v_owner  uuid;
  v_tz     text;
  v_today  date;
  v_now    timestamptz := now();
  v_p1     uuid;
  v_p2     uuid;
  v_c1     uuid;
  v_c2     uuid;
  v_s      uuid;
  v_a      uuid;
  v_t      timestamptz;
  v_d      date;
  v_u      record;
  v_w      record;
  v_we     record;
  v_k      integer;
  v_j      integer;
  v_len    integer;
  v_m      integer;
  v_pace   numeric;
  v_sub    timestamptz;
  v_reply  text;
begin
  perform setseed(0.42);
  if (select count(*) from public.organizations) <> 1 then
    raise exception 'expected exactly one business, found %', (select count(*) from public.organizations);
  end if;
  select id, timezone into v_org, v_tz from public.organizations;
  select user_id into v_owner from public.org_members
   where org_id = v_org and role = 'owner' and deactivated_at is null order by created_at limit 1;
  if exists (select 1 from auth.users where email like '%@demo.embody.test') then
    raise exception 'demo data already present: run supabase/demo/clean.sql first';
  end if;
  v_today := (v_now at time zone v_tz)::date;

  -- ── Accounts and memberships (the signup trigger makes each profile) ──
  update demo_people set id = gen_random_uuid(), joined = v_now - make_interval(weeks => weeks, hours => 2) where true;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', key || '@demo.embody.test', '',
         '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', name), joined, joined, '', '', '', ''
    from demo_people;
  insert into public.org_members (org_id, user_id, role, created_at)
  select v_org, id, role::public.member_role, joined from demo_people;
  update public.profiles p set active_org_id = v_org from demo_people d where p.id = d.id;

  -- ── Onboarding answers ──
  insert into public.client_profiles (org_id, user_id, goals, goal_note, experience, activity_level, sex, birth_year,
    height_cm, weight_kg, injury_areas, parq_bone_joint, days_per_week, session_minutes, available_days, preferred_times,
    locations, submitted_at, created_at, updated_at)
  select v_org, id, goals,
         case key when 'amara' then 'Feel confident in the gym and drop a dress size by summer.'
                  when 'priya' then 'Ease my lower back and move without pain.'
                  when 'maya' then 'Sub-25 minute 5K, then a half marathon.' end,
         exp, (array['light','moderate','moderate','very_active'])[1 + floor(random() * 4)::int], 'female',
         1988 + floor(random() * 13)::int, 158 + floor(random() * 17)::int, kg,
         case when key = 'priya' then '{lower_back}'::text[] else '{}' end, key = 'priya',
         3, 45, '{mon,wed,fri,sat}', case when random() < 0.5 then '{early,morning}'::text[] else '{evening}' end,
         case when prog = 2 then '{gym,outdoors}'::text[] else '{gym,home}' end,
         case when onboarded then joined + interval '1 hour' end, joined, joined + interval '1 hour'
    from demo_people where role = 'customer';

  -- ── Library: exercises (skips names the business already has), two programs ──
  insert into public.exercises (org_id, name, muscles, equipment, measure)
  select v_org, s.name, s.muscles, s.equipment, s.measure from (values
    ('Back squat', '{quads,glutes,hamstrings}'::text[], '{barbell}'::text[], 'reps'),
    ('Romanian deadlift', '{hamstrings,glutes,back}', '{barbell,dumbbell}', 'reps'),
    ('Hip thrust', '{glutes,hamstrings}', '{barbell,bench}', 'reps'),
    ('Walking lunge', '{quads,glutes}', '{none,dumbbell}', 'reps'),
    ('Plank', '{core}', '{none}', 'time'),
    ('Dumbbell bench press', '{chest,triceps,shoulders}', '{dumbbell,bench}', 'reps'),
    ('One-arm dumbbell row', '{back,biceps}', '{dumbbell,bench}', 'reps'),
    ('Overhead press', '{shoulders,triceps}', '{barbell,dumbbell}', 'reps'),
    ('Lat pulldown', '{back,biceps}', '{machine,cable}', 'reps'),
    ('Biceps curl', '{biceps}', '{dumbbell,barbell,cable}', 'reps'),
    ('Bulgarian split squat', '{quads,glutes}', '{dumbbell,bench}', 'reps'),
    ('Glute bridge', '{glutes,hamstrings}', '{none}', 'reps'),
    ('Dead bug', '{core}', '{none}', 'reps'),
    ('Side plank', '{core}', '{none}', 'time'),
    ('Goblet squat', '{quads,glutes,core}', '{dumbbell,kettlebell}', 'reps'),
    ('Step-up', '{quads,glutes}', '{bench,dumbbell}', 'reps'),
    ('Calf raise', '{calves}', '{none,dumbbell,machine}', 'reps'),
    ('Kettlebell swing', '{glutes,hamstrings,full_body}', '{kettlebell}', 'reps'),
    ('Push-up', '{chest,triceps,shoulders}', '{none}', 'reps'),
    ('Burpee', '{full_body,cardio}', '{none}', 'reps')
  ) as s(name, muscles, equipment, measure)
  on conflict (org_id, lower(trim(name))) do nothing;

  insert into public.programs (org_id, name, description, weeks) values
    (v_org, 'Strong & Sculpted', 'Three sessions a week: lower body, upper body, glutes and core. Add a little weight each week.', 8)
    returning id into v_p1;
  insert into public.programs (org_id, name, description, weeks) values
    (v_org, 'Run Strong 5K', 'Two strength sessions a week to keep runners fast and injury-free.', 6)
    returning id into v_p2;
  insert into public.workouts (org_id, program_id, name, position)
  select distinct v_org, case prog when 1 then v_p1 else v_p2 end, wname, wpos from demo_plan;
  insert into public.workout_exercises (org_id, workout_id, exercise_id, position, sets, reps, reps_max, seconds, load_kg,
                                        rest_seconds)
  select v_org, w.id, e.id, pl.epos, pl.sets, pl.reps, pl.reps_max, pl.secs, pl.load, pl.rest
    from demo_plan pl
    join public.workouts w on w.org_id = v_org and w.program_id = case pl.prog when 1 then v_p1 else v_p2 end
                          and w.position = pl.wpos
    join public.exercises e on e.org_id = v_org and lower(trim(e.name)) = lower(pl.ex);

  -- ── Per client history ──
  for v_u in select * from demo_people where role = 'customer' loop
    -- Program, workouts done, sets logged (loads creep up ~3% a week).
    if v_u.prog > 0 then
      insert into public.program_assignments (org_id, program_id, user_id, started_at)
      values (v_org, case v_u.prog when 1 then v_p1 else v_p2 end, v_u.id, v_u.joined + interval '1 day');
      for v_k in 0 .. v_u.weeks loop
        for v_w in select * from public.workouts
                    where program_id = case v_u.prog when 1 then v_p1 else v_p2 end order by position loop
          v_t := v_u.joined + interval '1 day' + make_interval(days => v_k * 7 + v_w.position * 2,
                                                                hours => 6 + floor(random() * 12)::int);
          continue when v_t > v_now - interval '2 hours' or random() > v_u.adh
                     or (v_u.lapsed and v_t > v_now - interval '15 days');
          insert into public.workout_sessions (org_id, user_id, workout_id, workout_name, started_at, completed_at)
          values (v_org, v_u.id, v_w.id, v_w.name, v_t, v_t + make_interval(mins => 45 + floor(random() * 20)::int))
          returning id into v_s;
          for v_we in select * from public.workout_exercises where workout_id = v_w.id order by position loop
            insert into public.set_logs (org_id, session_id, workout_exercise_id, exercise_id, set_no, reps, seconds,
                                         load_kg, done, logged_at)
            select v_org, v_s, v_we.id, v_we.exercise_id, n,
                   case when v_we.reps is not null then v_we.reps - (random() < 0.25)::int end,
                   v_we.seconds,
                   case when v_we.load_kg is not null then round(v_we.load_kg * (1 + 0.03 * v_k) * 2) / 2 end,
                   true, v_t + make_interval(mins => v_we.position * 9 + n * 2)
              from generate_series(1, v_we.sets) n;
          end loop;
        end loop;
      end loop;
    end if;

    -- Weekly measurements.
    insert into public.body_metrics (org_id, user_id, measured_on, weight_kg, body_fat_pct, waist_cm, hips_cm, updated_at,
                                     created_at)
    select v_org, v_u.id, (v_u.joined + make_interval(weeks => k))::date,
           round((v_u.kg + v_u.trend * k + (random() - 0.5) * 0.6)::numeric, 1),
           round((22 + (v_u.kg - 55) * 0.35 + v_u.trend * k * 0.6)::numeric, 1),
           round((66 + (v_u.kg - 55) * 0.7 + v_u.trend * k * 0.8)::numeric, 1),
           round((92 + (v_u.kg - 55) * 0.6 + v_u.trend * k * 0.5)::numeric, 1),
           v_u.joined + make_interval(weeks => k, hours => 1), v_u.joined + make_interval(weeks => k, hours => 1)
      from generate_series(0, greatest(v_u.weeks - 1, 0)) k
     where not (v_u.lapsed and v_u.joined + make_interval(weeks => k) > v_now - interval '15 days');

    -- Weekly check-ins (Sunday evening), most with a reply from the owner.
    for v_k in 0 .. 6 loop
      v_d := date_trunc('week', v_today)::date - 7 * v_k;
      v_sub := (v_d + 6)::timestamp at time zone v_tz + interval '19 hours';
      continue when v_d < v_u.joined::date or v_sub > v_now or random() > v_u.adh + 0.1
                 or (v_u.lapsed and v_sub > v_now - interval '15 days') or v_u.prog = 0;
      v_reply := case when random() < 0.65 and v_sub < v_now - interval '1 day' then
        (array['Love this, keep it up!', 'Great week. Let''s add a little weight on the squats next week.',
               'Sleep looks low; try the wind-down routine in the Library.',
               'Proud of you for showing up even on the busy days.',
               'Good progress. Remember protein at every meal.'])[1 + floor(random() * 5)::int] end;
      insert into public.check_ins (org_id, user_id, week_start, energy, sleep, stress, mood, nutrition, workouts, note,
                                    coach_reply, replied_by, replied_at, submitted_at)
      values (v_org, v_u.id, v_d, 2 + floor(random() * 4)::int, 2 + floor(random() * 4)::int,
              1 + floor(random() * 4)::int, 2 + floor(random() * 4)::int, 2 + floor(random() * 4)::int,
              case when v_u.adh > 0.85 then 'all' when v_u.adh > 0.65 then 'most' else 'some' end,
              case when random() < 0.4 then (array['Felt strong this week!', 'Busy at work, but got it done.',
                'Knees a bit sore after lunges.', 'Slept badly midweek.', 'Hit a new PB on hip thrusts!'])
                [1 + floor(random() * 5)::int] end,
              v_reply, case when v_reply is not null then v_owner end,
              case when v_reply is not null then v_sub + interval '14 hours' end, v_sub);
    end loop;

    -- Cycle: three logged periods, ovulation signs mid-cycle (Hana is on hormonal contraception).
    if v_u.key = 'hana' then
      insert into public.cycle_settings (org_id, user_id, status, reason)
      values (v_org, v_u.id, 'not_applicable', 'hormonal_contraception');
    elsif v_u.key <> 'grace' then
      insert into public.cycle_settings (org_id, user_id, status, share_with_team)
      values (v_org, v_u.id, case when v_u.key = 'priya' then 'irregular' else 'regular' end, v_u.key <> 'ivy');
      v_len := 26 + floor(random() * 5)::int;
      v_d := v_today - floor(random() * v_len)::int;
      for v_k in 0 .. 2 loop
        if v_u.key = 'priya' then v_len := 24 + floor(random() * 14)::int; end if;
        insert into public.cycle_days (org_id, user_id, day, flow, symptoms, updated_at, created_at)
        select v_org, v_u.id, v_d + i, (array['heavy','medium','medium','light','spotting'])[i + 1],
               case i when 0 then '{cramps,low_energy}'::text[] when 1 then '{cramps,bloating}' else '{}' end,
               (v_d + i)::timestamp at time zone v_tz + interval '9 hours',
               (v_d + i)::timestamp at time zone v_tz + interval '9 hours'
          from generate_series(0, 4) i where v_d + i <= v_today;
        if v_d + v_len - 14 <= v_today then
          insert into public.cycle_days (org_id, user_id, day, mucus, lh_test, symptoms, updated_at, created_at)
          values (v_org, v_u.id, v_d + v_len - 14, 'egg_white', 'positive', '{high_energy,high_libido}',
                  (v_d + v_len - 14)::timestamp at time zone v_tz + interval '9 hours',
                  (v_d + v_len - 14)::timestamp at time zone v_tz + interval '9 hours')
          on conflict do nothing;
        end if;
        v_d := v_d - v_len;
      end loop;
    end if;

    -- Activities: Maya and Lena run with GPS, others walk or do yoga.
    for v_k in 0 .. v_u.weeks * 7 loop
      v_t := (v_today - v_k)::timestamp at time zone v_tz + make_interval(hours => 6 + floor(random() * 13)::int);
      continue when v_t > v_now or v_t < v_u.joined or (v_u.lapsed and v_t > v_now - interval '15 days');
      if (v_u.key = 'maya' and extract(isodow from v_t) in (2, 4, 7))
         or (v_u.key = 'lena' and extract(isodow from v_t) in (3, 6) and random() < 0.8) then
        select * into v_we from demo_routes order by random() limit 1;
        v_pace := case v_u.key when 'maya' then 5.1 else 6.2 end + random() * 0.6;
        v_m := v_we.metres;
        insert into public.activities (org_id, user_id, type, source, started_at, duration_s, distance_m, created_at)
        values (v_org, v_u.id, 'run', 'gps', v_t, round(v_m / 1000.0 * v_pace * 60), v_m,
                v_t + make_interval(secs => round(v_m / 1000.0 * v_pace * 60)))
        returning id into v_a;
        insert into public.activity_routes (org_id, activity_id, polyline) values (v_org, v_a, v_we.polyline);
      elsif v_u.key in ('amara', 'sofia', 'zoe', 'ivy') and random() < 0.22 then
        v_m := 2500 + floor(random() * 4000)::int;
        insert into public.activities (org_id, user_id, type, source, started_at, duration_s, distance_m, created_at)
        values (v_org, v_u.id, 'walk', 'manual', v_t, round(v_m / 1000.0 * 11.5 * 60), v_m, v_t + interval '1 hour');
      elsif v_u.key = 'priya' and random() < 0.3 then
        insert into public.activities (org_id, user_id, type, source, started_at, duration_s, note, created_at)
        values (v_org, v_u.id, 'yoga', 'manual', v_t, (30 + floor(random() * 3)::int * 15) * 60, 'Back-friendly flow',
                v_t + interval '1 hour');
      end if;
    end loop;
    if v_u.key in ('maya', 'lena') then
      insert into public.activity_settings (org_id, user_id, share_routes) values (v_org, v_u.id, v_u.key = 'maya');
    end if;

    -- Watch data, last 30 days.
    if v_u.key in ('amara', 'zoe', 'lena', 'maya', 'hana') then
      insert into public.health_days (org_id, user_id, source, day, steps, resting_hr, hrv_ms, sleep_min, updated_at)
      select v_org, v_u.id, 'apple_health', v_today - i,
             case when v_u.key = 'maya' then 9000 else 4500 end + floor(random() * 7000)::int,
             case when v_u.key = 'maya' then 52 else 58 end + floor(random() * 9)::int,
             round((38 + random() * 45)::numeric, 1), 360 + floor(random() * 150)::int,
             least(v_now, (v_today - i)::timestamp at time zone v_tz + interval '8 hours')
        from generate_series(0, 29) i where (v_today - i) >= v_u.joined::date;
    end if;
  end loop;

  -- ── Goals ──
  insert into public.goals (org_id, user_id, title, metric, unit, start_value, target_value, current_value, due_on, status)
  select v_org, d.id, g.title, g.metric, g.unit, g.sv, g.tv, g.cv, v_today + g.due, g.status
    from demo_people d join (values
      ('amara', 'Lose 6 kg', 'weight', null, 78, 72, 75.1, 90, 'active'),
      ('zoe',   'Hip thrust 80 kg', 'lift', null, 50, 80, 65, 60, 'active'),
      ('zoe',   'First unassisted pull-up', 'custom', 'reps', 0, 1, 1, 0, 'achieved'),
      ('lena',  'Run 10 km', 'custom', 'km', 5, 10, 8, 45, 'active'),
      ('priya', 'Mobility 10 min a day', 'habit', null, 0, 30, 17, 30, 'active'),
      ('sofia', 'Waist down 5 cm', 'waist', null, 92, 87, 89.5, 60, 'active'),
      ('hana',  'Back squat 1.5× bodyweight', 'lift', null, 80, 100, 90, 75, 'active'),
      ('maya',  'Sub-25 min 5K', 'custom', 'min', 27.5, 25, 25.8, 40, 'active'),
      ('ivy',   'Gain 2 kg lean mass', 'weight', null, 59, 61, 59.6, 90, 'active')
    ) as g(key, title, metric, unit, sv, tv, cv, due, status) on g.key = d.key;

  -- ── Messages ──
  insert into public.messages (org_id, client_id, sender_id, body, created_at)
  select v_org, d.id, case when m.from_coach then v_owner else d.id end, m.body, v_now - m.ago
    from demo_people d join (values
      ('amara', false, 'Hi! Can I swap Friday''s session for Saturday this week?', interval '3 days 4 hours'),
      ('amara', true,  'Of course, just do it whenever suits you. Enjoy!', interval '3 days 2 hours'),
      ('amara', false, 'Done! Squats felt so much easier 💪', interval '1 day 5 hours'),
      ('sofia', true,  'Hey Sofia, haven''t seen a workout in a couple of weeks. Everything ok?', interval '2 days'),
      ('sofia', false, 'Sorry, work has been crazy. Back on it Monday!', interval '1 day 20 hours'),
      ('priya', false, 'My lower back was a bit tight after deadlifts.', interval '5 days'),
      ('priya', true,  'Thanks for telling me. Swap RDLs for glute bridges this week and we''ll review on Friday.', interval '4 days 22 hours'),
      ('maya',  false, 'New 5K PB this morning! 25:48', interval '6 hours'),
      ('maya',  true,  'Amazing!! Sub-25 is coming 🎉', interval '5 hours')
    ) as m(key, from_coach, body, ago) on m.key = d.key;

  -- ── Challenges ──
  insert into public.challenges (org_id, title, description, metric, starts_on, ends_on, audience)
  values (v_org, 'December 12-workout challenge', 'Complete 12 workouts before the new year.', 'workouts',
          date_trunc('month', v_today)::date, (date_trunc('month', v_today) + interval '1 month - 1 day')::date, 'all')
  returning id into v_c1;
  insert into public.challenges (org_id, title, description, metric, starts_on, ends_on, audience)
  values (v_org, '10k steps a day', 'Tick each day you hit 10,000 steps.', 'habit', v_today - 10, v_today + 20, 'all')
  returning id into v_c2;
  insert into public.challenges (org_id, title, description, metric, starts_on, ends_on, audience)
  values (v_org, 'January check-in streak', 'Check in every week in January.', 'check_ins',
          (date_trunc('month', v_today) + interval '1 month')::date,
          (date_trunc('month', v_today) + interval '2 months - 1 day')::date, 'draft');
  insert into public.challenge_participants (org_id, challenge_id, user_id, joined_at)
  select v_org, v_c1, id, greatest(joined, date_trunc('month', v_now)) + interval '3 hours' from demo_people
   where key in ('amara', 'zoe', 'sofia', 'hana', 'maya', 'ivy');
  insert into public.challenge_participants (org_id, challenge_id, user_id, joined_at)
  select v_org, v_c2, id, (v_today - 10)::timestamp at time zone v_tz + interval '8 hours' from demo_people
   where key in ('amara', 'lena', 'maya', 'priya');
  insert into public.challenge_ticks (org_id, challenge_id, user_id, day, created_at)
  select v_org, v_c2, d.id, v_today - i, least(v_now, (v_today - i)::timestamp at time zone v_tz + interval '20 hours')
    from demo_people d, generate_series(0, 10) i
   where d.key in ('amara', 'lena', 'maya', 'priya') and random() < case d.key when 'priya' then 0.4 else 0.8 end;

  -- ── Classes ──
  insert into public.classes (org_id, title, description, starts_at, duration_min, online_url, location, capacity)
  values
    (v_org, 'Sunrise Glutes & Core', 'Bring water and a mat.', (v_today + 1)::timestamp at time zone v_tz + interval '7 hours',
     45, null, 'Studio 1', 12),
    (v_org, 'Mobility Flow (online)', 'Gentle full-body mobility. Camera optional.',
     (v_today + 3)::timestamp at time zone v_tz + interval '19 hours', 40, 'https://meet.example.com/embody-mobility', null, 30),
    (v_org, 'Strength Foundations', 'Learn to squat, hinge and press with confidence.',
     (v_today + 6)::timestamp at time zone v_tz + interval '10 hours', 60, null, 'Studio 1', 6),
    (v_org, 'Cycle-Synced Training Q&A', 'How to train with your cycle, live questions.',
     (v_today - 3)::timestamp at time zone v_tz + interval '18 hours', 60, 'https://meet.example.com/embody-qa', null, 50);
  insert into public.class_bookings (org_id, class_id, user_id, created_at)
  select v_org, c.id, d.id, v_now - interval '1 day'
    from public.classes c, demo_people d
   where c.org_id = v_org and d.role = 'customer' and d.key <> 'grace'
     and ((c.title = 'Sunrise Glutes & Core' and d.key in ('amara', 'zoe', 'hana', 'ivy', 'sofia'))
       or (c.title = 'Mobility Flow (online)' and d.key in ('priya', 'lena', 'maya', 'amara', 'sofia', 'zoe', 'ivy'))
       or (c.title = 'Strength Foundations' and d.key in ('amara', 'zoe', 'priya', 'hana', 'ivy', 'sofia'))
       or (c.title = 'Cycle-Synced Training Q&A' and d.key in ('amara', 'lena', 'maya', 'priya', 'ivy', 'zoe')));

  -- ── Library materials ──
  insert into public.resources (org_id, title, description, kind, url, topics, phase, audience) values
    (v_org, 'Eat well: the basics', 'Plate guide, protein and fibre.', 'link', 'https://www.nhs.uk/live-well/eat-well/',
     '{nutrition}', null, 'all'),
    (v_org, 'Exercise guidelines', 'How much activity you need each week.', 'link', 'https://www.nhs.uk/live-well/exercise/',
     '{training}', null, 'all'),
    (v_org, 'Periods: what''s normal', 'Read before your first cycle-synced block.', 'link',
     'https://www.nhs.uk/conditions/periods/', '{cycle}', 'menstrual', 'all'),
    (v_org, 'Mind your mind', 'Sleep, stress and mood tips.', 'link', 'https://www.nhs.uk/every-mind-matters/',
     '{mindset}', null, 'all'),
    (v_org, 'Back pain: keep moving', 'For Priya: why gentle movement helps.', 'link',
     'https://www.nhs.uk/conditions/back-pain/', '{training}', null, 'selected');
  insert into public.resource_shares (org_id, resource_id, user_id)
  select v_org, r.id, d.id from public.resources r, demo_people d
   where r.org_id = v_org and r.title = 'Back pain: keep moving' and d.key = 'priya';

  -- ── Premium (comped), trainer assignments ──
  insert into public.client_entitlements (org_id, user_id, feature, source)
  select v_org, id, 'premium', 'comp' from demo_people where key in ('zoe', 'maya');
  insert into public.client_coaches (org_id, client_id, coach_id, assigned_by)
  select v_org, d.id, (select id from demo_people where key = 'tasha'), v_owner
    from demo_people d where d.key in ('lena', 'maya', 'hana', 'ivy');

  raise notice 'demo seeded: % members, % workouts, % activities, % check-ins',
    (select count(*) from public.org_members where org_id = v_org),
    (select count(*) from public.workout_sessions where org_id = v_org),
    (select count(*) from public.activities where org_id = v_org),
    (select count(*) from public.check_ins where org_id = v_org);
end $$;
drop table demo_people, demo_plan, demo_routes;
