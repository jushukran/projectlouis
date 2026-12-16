-- Goals & monitoring: goals (client own, team for clients), body metrics, progress photos and their Storage
-- objects, weekly check-ins (one per week, reply), the message thread, and client_flags().
-- Fixture: alpha has owner@a / staff@a / cust@a / free@a (a client since 10); 03 left a goal, metrics, a photo, a check-in
-- and a message for cust@a.

create temp table ids (k text primary key, v uuid);
grant select, insert on ids to authenticated;
insert into ids values ('cust', pg_temp.uid('cust@a.test')), ('free', pg_temp.uid('free@a.test')),
                       ('staff', pg_temp.uid('staff@a.test'));

-- ───────────────────────── Goals ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
insert into public.goals (user_id, title, metric, start_value, target_value, status, created_by, created_at, achieved_at)
values (auth.uid(), 'Squat 60 kg', 'lift', 40, 60, 'active', (select v from ids where k = 'staff'), '2000-01-01', '2000-01-01');
select pg_temp.check((select created_by = auth.uid() and created_at > '2001-01-01' and achieved_at is null from public.goals),
  'server stamps a client''s goal (author, time, not achieved)');
update public.goals set status = 'achieved', current_value = 60 where title = 'Squat 60 kg';
select pg_temp.check((select achieved_at is not null from public.goals where title = 'Squat 60 kg'), 'achieving stamps the time');
select pg_temp.expect_error(format($$insert into public.goals (user_id, title, metric, target_value) values (%L, 'Theirs', 'habit', 3)$$,
                                   (select v from ids where k = 'cust')), 'a client can''t set a goal for another client');
select pg_temp.expect_error($$insert into public.goals (user_id, title, metric, unit, target_value) values (auth.uid(), 'Odd', 'weight', 'st', 60)$$,
  'a unit only on custom goals');
select pg_temp.check((select count(*) from public.goals) = 1, 'a client sees only their own goals');
update public.goals set title = 'pwned' where user_id = (select v from ids where k = 'cust');
reset role;
select pg_temp.check(not exists (select 1 from public.goals where title = 'pwned'), 'a client can''t edit another client''s goal');

select pg_temp.act_as('staff@a.test');
set role authenticated;
insert into public.goals (user_id, title, metric, start_value, target_value)
values ((select v from ids where k = 'free'), 'Lose 5 kg', 'weight', 70, 65);
select pg_temp.check((select created_by = auth.uid() from public.goals where title = 'Lose 5 kg'), 'the coach sets a goal for a client');
select pg_temp.expect_error(format($$insert into public.goals (user_id, title, metric, target_value) values (%L, 'Staff goal', 'habit', 3)$$,
                                   (select v from ids where k = 'staff')), 'no goals for a team member');
select pg_temp.check((select count(*) from public.goals where user_id = (select v from ids where k = 'free')) = 2,
  'the coach sees a client''s goals');
reset role;

-- ───────────────────────── Body metrics ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.log_body_metrics(current_date - 7, 70.04, 28, 80, null, null, null, null) ->> 'ok')::boolean,
  'a client logs metrics');
select pg_temp.check((public.log_body_metrics(current_date - 7, 69.5, null, null, null, null, null, null) ->> 'ok')::boolean,
  'logging the same day again replaces it');
select pg_temp.check((select weight_kg = 69.5 and body_fat_pct is null from public.body_metrics where measured_on = current_date - 7),
  'the whole day is replaced');
select pg_temp.check(public.log_body_metrics(current_date, 9, null, null, null, null, null, null) ->> 'field' = 'weight_kg',
  'an impossible weight is refused by field');
select pg_temp.check(public.log_body_metrics(current_date + 3, 70, null, null, null, null, null, null) ->> 'field' = 'day',
  'no future days');
select public.log_body_metrics(current_date, 69, null, null, null, null, null, null);
select pg_temp.check((public.log_body_metrics(current_date, null, null, null, null, null, null, null) ->> 'deleted')::boolean,
  'an empty day deletes');
select pg_temp.expect_error($$insert into public.body_metrics (user_id, measured_on, weight_kg) values (auth.uid(), current_date, 60)$$,
  'no direct metric writes');
select pg_temp.check((select count(*) from public.body_metrics) = 1, 'a client sees only their own metrics');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check(public.log_body_metrics(current_date, 70, null, null, null, null, null, null) ->> 'reason' = 'not_client',
  'the team can''t log metrics');
select pg_temp.check((select count(*) from public.body_metrics) = 2, 'the team reads every client''s metrics');
reset role;

-- ───────────────────────── Progress photos ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
insert into ids values ('photo', gen_random_uuid());
insert into public.progress_photos (id, user_id, taken_on, pose, file_path)
select v, auth.uid(), current_date, 'front', public.current_org() || '/' || auth.uid() || '/' || v || '.jpg' from ids where k = 'photo';
insert into storage.objects (bucket_id, name) select 'progress-photos', file_path from public.progress_photos;
select pg_temp.expect_error(format($$insert into public.progress_photos (user_id, taken_on, pose, file_path) values (auth.uid(), current_date, 'side', %L)$$,
                                   public.current_org() || '/' || auth.uid() || '/other.jpg'), 'a photo path must be <org>/<user>/<id>.<ext>');
select pg_temp.expect_error(format($$insert into storage.objects (bucket_id, name) values ('progress-photos', %L)$$,
                                   public.current_org() || '/' || auth.uid() || '/' || gen_random_uuid() || '.jpg'),
  'no upload without a photo row');
select pg_temp.expect_error(format($$insert into storage.objects (bucket_id, name) values ('progress-photos', %L)$$,
                                   public.current_org() || '/' || (select v from ids where k = 'cust') || '/x.jpg'),
  'no upload into another client''s folder');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'progress-photos') = 1,
  'a client reads only their own photo files');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.progress_photos where user_id = (select v from ids where k = 'free')) = 0,
  'a client can''t see another client''s photos');
delete from storage.objects where bucket_id = 'progress-photos' and split_part(name, '/', 2) = (select v from ids where k = 'free')::text;
delete from public.progress_photos where user_id = (select v from ids where k = 'free');
reset role;
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'progress-photos'
                        and split_part(name, '/', 2) = (select v from ids where k = 'free')::text) = 1
                 and (select count(*) from public.progress_photos where user_id = (select v from ids where k = 'free')) = 1,
  'a client can''t delete another client''s photo or file');

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'progress-photos') = 2
                 and (select count(*) from public.progress_photos) = 2, 'the team reads every client''s photos and files');
select pg_temp.expect_error(format($$insert into storage.objects (bucket_id, name) values ('progress-photos', %L)$$,
                                   public.current_org() || '/' || auth.uid() || '/x.jpg'), 'the team can''t upload photos');
select pg_temp.expect_error(format($$insert into public.progress_photos (id, user_id, taken_on, pose, file_path) select g, %L, current_date, 'side', %L || '/' || %L || '/' || g || '.jpg' from gen_random_uuid() g$$,
                                   (select v from ids where k = 'free'), public.current_org(), (select v from ids where k = 'free')),
  'the team can''t add photos');
delete from storage.objects where bucket_id = 'progress-photos';
reset role;
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'progress-photos'
                        and name like pg_temp.org('alpha') || '/%') = 2, 'the team can''t delete photo files');

select pg_temp.act_as('free@a.test');
set role authenticated;
delete from storage.objects where bucket_id = 'progress-photos' and name like '%' || (select v from ids where k = 'photo') || '%';
delete from public.progress_photos where id = (select v from ids where k = 'photo');
reset role;
select pg_temp.check(not exists (select 1 from public.progress_photos where id = (select v from ids where k = 'photo'))
                 and not exists (select 1 from storage.objects where name like '%' || (select v from ids where k = 'photo') || '%'),
  'a client deletes their own photo and file');

-- ───────────────────────── Check-ins ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.submit_check_in(3, 4, 2, 4, 3, 'most', ' Good week ') ->> 'ok')::boolean, 'a client checks in');
select pg_temp.check((public.submit_check_in(4, 4, 2, 4, 3, 'all', null) ->> 'ok')::boolean, 'checking in again this week replaces it');
select pg_temp.check((select count(*) = 1 and min(energy) = 4 and min(note) is null and extract(isodow from min(week_start)) = 1
                        from public.check_ins), 'one check-in per week, on a Monday');
select pg_temp.check(public.submit_check_in(6, 4, 2, 4, 3, 'all', null) ->> 'field' = 'energy', 'out-of-range answer refused');
select pg_temp.check(public.submit_check_in(3, 4, 2, 4, 3, 'lots', null) ->> 'field' = 'workouts', 'unknown workouts answer refused');
select pg_temp.check(public.reply_check_in((select id from public.check_ins), 'Me?') ->> 'reason' = 'not_team', 'a client can''t reply');
select pg_temp.expect_error($$insert into public.check_ins (user_id, week_start, energy, sleep, stress, mood, nutrition, workouts)
                              values (auth.uid(), '2026-01-05', 3, 3, 3, 3, 3, 'all')$$, 'no direct check-in writes');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check(public.submit_check_in(3, 3, 3, 3, 3, 'all', null) ->> 'reason' = 'not_client', 'the team can''t check in');
select pg_temp.check((public.reply_check_in((select id from public.check_ins where user_id = (select v from ids where k = 'free')),
                                            ' Great work! ') ->> 'ok')::boolean, 'the coach replies');
select pg_temp.check(public.reply_check_in(gen_random_uuid(), 'x') ->> 'reason' = 'not_found', 'unknown check-in');
select pg_temp.check(public.reply_check_in((select id from public.check_ins limit 1), ' ') ->> 'reason' = 'invalid', 'empty reply refused');
reset role;

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((select coach_reply = 'Great work!' and replied_by = (select v from ids where k = 'staff') from public.check_ins),
  'the client sees the reply');
select pg_temp.check(public.submit_check_in(1, 1, 1, 1, 1, 'none', null) ->> 'reason' = 'replied', 'no changes after the coach replied');
reset role;

-- ───────────────────────── Messages ─────────────────────────

select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((public.send_message(null, ' Hi coach ') ->> 'ok')::boolean, 'a client messages their coach');
select pg_temp.check(public.send_message((select v from ids where k = 'cust'), 'psst') ->> 'reason' = 'not_allowed',
  'a client can''t write into another client''s thread');
select pg_temp.check(public.send_message(null, '   ') ->> 'reason' = 'invalid', 'an empty message is refused');
select pg_temp.expect_error($$insert into public.messages (client_id, sender_id, body) values (auth.uid(), auth.uid(), 'x')$$,
  'no direct message writes');
select pg_temp.check((select count(*) = 1 and min(body) = 'Hi coach' from public.messages), 'a client sees only their own thread');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
select pg_temp.check((public.send_message((select v from ids where k = 'free'), 'Hi there') ->> 'ok')::boolean, 'the coach replies in the thread');
select pg_temp.check(public.send_message((select v from ids where k = 'staff'), 'x') ->> 'reason' = 'not_found',
  'no threads with team members');
select pg_temp.check(public.send_message(null, 'x') ->> 'reason' = 'not_found', 'the team must name the client');
reset role;

select pg_temp.act_as('walkin@b.test');
set role authenticated;
select pg_temp.check(public.send_message(null, 'hello?') ->> 'reason' = 'not_allowed', 'a pending member can''t message');
reset role;

-- ───────────────────────── Flags ─────────────────────────

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select last_check_in is not null and last_metric = current_date - 7 and workouts_week = 0 and not has_program
                        from public.client_flags() where user_id = (select v from ids where k = 'free')),
  'flags: free checked in, last measured a week ago, no program');
select pg_temp.check((select count(*) from public.client_flags()) = (select count(*) from public.org_members where role = 'customer'),
  'flags: one row per client of the business');
reset role;
select pg_temp.act_as('free@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.client_flags()) = 0, 'a client gets no flags');
reset role;

\echo 'ALL MONITORING CHECKS PASSED'
