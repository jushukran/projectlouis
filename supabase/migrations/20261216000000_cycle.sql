-- Phase 3 (Cycle tracking): a client's period / symptom / ovulation-sign log, their cycle settings, and the
-- business's phase guidance (food, training, self-care per cycle phase).
--
--  * Sensitive health data. One cycle_settings row per client membership holds their status (regular, irregular,
--    not_applicable + reason) and share_with_team (default on). The team reads a client's settings and logs ONLY
--    while share_with_team is on: RLS enforces it (team_read checks the settings row), not the UI. Turning sharing
--    off hides everything, status included; the coach sees "not shared" either way.
--  * cycle_days: one row per client per day, `day` is the client's LOCAL date (the app sends it). Nobody writes
--    the cycle tables directly: save_cycle_settings / log_cycle_day write the caller's own rows, server stamps.
--    Logging a day creates the settings row (sharing on) if the client never opened settings.
--  * Phase prediction happens in the app (src/lib/cycle.ts), from the logged period days.
--  * cycle_guidance: one block per (phase, topic); the team writes directly (RLS is_team), clients of the
--    business read. seed_cycle_guidance() (owner) adds the default text; existing businesses are seeded here.
--  * BBT in °C to 2 decimals. Rows cascade with the membership (removal / account deletion).

create table public.cycle_settings (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  user_id           uuid not null,
  status            text check (status in ('regular', 'irregular', 'not_applicable')),
  reason            text check (reason in ('pregnant', 'menopause', 'hormonal_contraception', 'other')),
  share_with_team   boolean not null default true,
  updated_at        timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  check (reason is null or status = 'not_applicable'),
  unique (org_id, user_id),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.cycle_settings');

create table public.cycle_days (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  user_id     uuid not null,
  day         date not null,
  flow        text check (flow in ('spotting', 'light', 'medium', 'heavy')),
  symptoms    text[] not null default '{}' check (coalesce(array_ndims(symptoms), 1) = 1 and symptoms <@ array[
                'cramps', 'bloating', 'headache', 'breast_tenderness', 'acne', 'cravings', 'low_energy',
                'high_energy', 'mood_low', 'irritable', 'mood_great', 'poor_sleep', 'high_libido']::text[]),
  mucus       text check (mucus in ('dry', 'sticky', 'creamy', 'watery', 'egg_white')),
  lh_test     text check (lh_test in ('negative', 'positive')),
  bbt_c       numeric(4, 2) check (bbt_c between 34 and 42),
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  check (flow is not null or cardinality(symptoms) > 0 or mucus is not null or lh_test is not null or bbt_c is not null),
  unique (org_id, user_id, day),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);
call public.make_tenant_table('public.cycle_days');

create table public.cycle_guidance (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  phase       text not null check (phase in ('menstrual', 'follicular', 'ovulatory', 'luteal')),
  topic       text not null check (topic in ('nutrition', 'training', 'self_care')),
  title       text not null check (length(trim(title)) between 2 and 80),
  body        text not null check (length(trim(body)) between 1 and 1500),
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (org_id, phase, topic)
);
call public.make_tenant_table('public.cycle_guidance');

-- The team writes guidance directly: the server stamps updated_at, whatever the request says.
create function public.cycle_guidance_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger cycle_guidance_stamp before insert or update on public.cycle_guidance
  for each row execute function public.cycle_guidance_stamp();

-- ───────────────────────── Policies ─────────────────────────

create policy self_read on public.cycle_settings for select to authenticated using (user_id = auth.uid());
create policy team_read on public.cycle_settings for select to authenticated
  using (share_with_team and public.is_team());
create policy self_read on public.cycle_days for select to authenticated using (user_id = auth.uid());
-- Through cycle_settings' own RLS: a settings row the team can't see (sharing off, or none) hides the logs.
create policy team_read on public.cycle_days for select to authenticated
  using (public.is_team() and exists (select 1 from public.cycle_settings s
                                       where s.org_id = cycle_days.org_id and s.user_id = cycle_days.user_id
                                         and s.share_with_team));
revoke insert, update, delete on public.cycle_settings, public.cycle_days from anon, authenticated;

create policy team_all on public.cycle_guidance for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy client_read on public.cycle_guidance for select to authenticated using (public.my_role() = 'customer');

-- ───────────────────────── RPCs ─────────────────────────

-- The client sets their cycle status and whether their coach may see their cycle data.
-- Refusals: not_client, invalid (+ field).
create function public.save_cycle_settings(p_status text, p_reason text, p_share boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  if p_status is null or p_status not in ('regular', 'irregular', 'not_applicable') then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'status');
  end if;
  if p_reason is not null and (p_status <> 'not_applicable'
                               or p_reason not in ('pregnant', 'menopause', 'hormonal_contraception', 'other')) then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'reason');
  end if;
  if p_share is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'share');
  end if;
  insert into public.cycle_settings as c (org_id, user_id, status, reason, share_with_team)
  values (public.current_org(), auth.uid(), p_status, p_reason, p_share)
  on conflict (org_id, user_id) do update set
    status = excluded.status, reason = excluded.reason, share_with_team = excluded.share_with_team, updated_at = now()
  where c.org_id = excluded.org_id and c.user_id = excluded.user_id;
  return jsonb_build_object('ok', true);
end $$;
alter function public.save_cycle_settings(text, text, boolean) owner to app_definer;

-- The client records one day (their local date): the whole day is replaced; an empty day deletes the row.
-- Refusals: not_client, invalid (+ field: day, symptoms, flow, mucus, lh_test, bbt_c).
create function public.log_cycle_day(p_day date, p_flow text, p_symptoms text[], p_mucus text, p_lh_test text,
                                     p_bbt_c numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_symptoms text[];
  v_field    text;
begin
  if public.my_role() is distinct from 'customer' then
    return jsonb_build_object('ok', false, 'reason', 'not_client');
  end if;
  -- Local dates run up to a day ahead of the server's UTC date; two years back is plenty for averages.
  if p_day is null or p_day > current_date + 1 or p_day < current_date - 730 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'day');
  end if;
  if coalesce(array_ndims(p_symptoms), 1) > 1 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'field', 'symptoms');
  end if;
  v_symptoms := coalesce((select array_agg(distinct x order by x) from unnest(p_symptoms) x where x is not null), '{}');

  if p_flow is null and cardinality(v_symptoms) = 0 and p_mucus is null and p_lh_test is null and p_bbt_c is null then
    delete from public.cycle_days where org_id = public.current_org() and user_id = auth.uid() and day = p_day;
    return jsonb_build_object('ok', true, 'deleted', true);
  end if;

  begin
    insert into public.cycle_days as d (org_id, user_id, day, flow, symptoms, mucus, lh_test, bbt_c)
    values (public.current_org(), auth.uid(), p_day, p_flow, v_symptoms, p_mucus, p_lh_test, round(p_bbt_c, 2))
    on conflict (org_id, user_id, day) do update set
      flow = excluded.flow, symptoms = excluded.symptoms, mucus = excluded.mucus, lh_test = excluded.lh_test,
      bbt_c = excluded.bbt_c, updated_at = now()
    where d.org_id = excluded.org_id and d.user_id = excluded.user_id and d.day = excluded.day;
  exception when check_violation or numeric_value_out_of_range then
    get stacked diagnostics v_field = constraint_name;
    return jsonb_build_object('ok', false, 'reason', 'invalid',
                              'field', coalesce(nullif(regexp_replace(v_field, '^cycle_days_(.*)_check$', '\1'), ''), 'bbt_c'));
  end;
  insert into public.cycle_settings (org_id, user_id) values (public.current_org(), auth.uid())
  on conflict (org_id, user_id) do nothing;
  return jsonb_build_object('ok', true);
end $$;
alter function public.log_cycle_day(date, text, text[], text, text, numeric) owner to app_definer;

-- Default guidance text, shared by the migration's backfill and seed_cycle_guidance(). Internal.
create function public.cycle_guidance_defaults() returns table (phase text, topic text, title text, body text)
language sql immutable set search_path = public as $$
  select * from (values
    ('menstrual', 'nutrition', 'Replenish and warm up',
     'Iron-rich foods (lean red meat, lentils, spinach) with vitamin C to absorb it. Warm meals: soups, stews, '
     || 'oats. Magnesium (dark chocolate, pumpkin seeds) can ease cramps. Keep drinking water.'),
    ('menstrual', 'training', 'Move gently',
     'Walking, mobility, yoga or light strength work. Train by feel: lighter loads on heavy days are fine, and '
     || 'rest is training too.'),
    ('menstrual', 'self_care', 'Slow down',
     'Prioritise sleep, use heat for cramps and keep your plans light where you can. Notice what you need.'),
    ('follicular', 'nutrition', 'Follicular phase foods',
     'Fresh and light: leafy greens, sprouts, citrus, fermented foods (kimchi, yoghurt), lean protein and '
     || 'whole grains to fuel rising energy.'),
    ('follicular', 'training', 'Build and try new things',
     'Energy is climbing: a good time for strength progressions, new skills and higher-intensity sessions.'),
    ('follicular', 'self_care', 'Plan and start',
     'Use the fresh energy to plan your month, start projects and be social.'),
    ('ovulatory', 'nutrition', 'Fibre and antioxidants',
     'Colourful vegetables, berries, quinoa and plenty of fibre; keep protein up and stay hydrated.'),
    ('ovulatory', 'training', 'Peak performance',
     'Strength and power often peak: go for personal bests and intervals. Warm up well and control landings.'),
    ('ovulatory', 'self_care', 'Connect',
     'Confidence and communication tend to be high: good days for big conversations and time with others.'),
    ('luteal', 'nutrition', 'Steady blood sugar',
     'Complex carbs (sweet potato, brown rice), magnesium and B6 foods (bananas, chickpeas, seeds). Regular '
     || 'meals help with cravings; go easy on caffeine and salt if you bloat.'),
    ('luteal', 'training', 'Steady and strong',
     'Keep strength training at moderate loads, add steady cardio and Pilates. Ease off in the last few days '
     || 'if energy dips.'),
    ('luteal', 'self_care', 'Wind down',
     'Protect your sleep, journal, and say no to extras. Be kind to yourself as your period approaches.')
  ) as v(phase, topic, title, body)
$$;

-- The owner adds the default guidance to the current business; blocks already there are kept.
create function public.seed_cycle_guidance() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_added integer;
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  insert into public.cycle_guidance (phase, topic, title, body)
  select phase, topic, title, body from public.cycle_guidance_defaults()
  on conflict (org_id, phase, topic) do nothing;
  get diagnostics v_added = row_count;
  return jsonb_build_object('ok', true, 'added', v_added);
end $$;
alter function public.seed_cycle_guidance() owner to app_definer;

-- Existing businesses start with the default text.
insert into public.cycle_guidance (org_id, phase, topic, title, body)
select o.id, d.phase, d.topic, d.title, d.body from public.organizations o cross join public.cycle_guidance_defaults() d
on conflict (org_id, phase, topic) do nothing;

revoke execute on function public.cycle_guidance_defaults(), public.cycle_guidance_stamp() from public, anon, authenticated;
grant  execute on function public.cycle_guidance_defaults() to app_definer;
revoke execute on function public.save_cycle_settings(text, text, boolean),
  public.log_cycle_day(date, text, text[], text, text, numeric), public.seed_cycle_guidance() from public, anon;
grant  execute on function public.save_cycle_settings(text, text, boolean),
  public.log_cycle_day(date, text, text[], text, text, numeric), public.seed_cycle_guidance() to authenticated;
