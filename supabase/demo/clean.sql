-- Removes everything supabase/demo/seed.sql added. Demo members' rows go with their accounts (cascades);
-- the shared content goes by title. Exercises stay (they are the business's library either way).
do $$
declare
  v_org uuid;
begin
  if (select count(*) from public.organizations) <> 1 then
    raise exception 'expected exactly one business';
  end if;
  select id into v_org from public.organizations;
  delete from auth.users where email like '%@demo.embody.test';
  delete from public.programs where org_id = v_org and name in ('Strong & Sculpted', 'Run Strong 5K');
  delete from public.challenges where org_id = v_org
     and title in ('December 12-workout challenge', '10k steps a day', 'January check-in streak');
  delete from public.classes where org_id = v_org and title in ('Sunrise Glutes & Core', 'Mobility Flow (online)',
     'Strength Foundations', 'Cycle-Synced Training Q&A');
  delete from public.resources where org_id = v_org and title in ('Eat well: the basics', 'Exercise guidelines',
     'Periods: what''s normal', 'Mind your mind', 'Back pain: keep moving');
end $$;
