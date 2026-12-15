-- Materials & classes: resource audiences (draft / all / selected) and their Storage files, class booking
-- (capacity, start time, cancel, idempotent), server stamps, no direct booking writes.
-- Fixture from 03: alpha has a published file 'Guide a' (in Storage) and 'Webinar a' booked by cust@a.test.
-- cust5@a.test joins alpha here.

select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.create_invite('cust5@a.test', 'customer');
reset role;
select pg_temp.new_user('cust5@a.test', 'Fay Client');

select pg_temp.act_as('owner@a.test');
set role authenticated;
create temp table ids (k text primary key, v uuid);
insert into ids values ('draft', gen_random_uuid()), ('picked', gen_random_uuid());
insert into public.resources (id, title, kind, file_path, file_name, mime_type, topics, phase)
select v, 'Luteal recipes', 'file', public.current_org() || '/' || v || '/recipes.pdf', 'recipes.pdf', 'application/pdf',
       '{recipes,nutrition}', 'luteal' from ids where k = 'draft';
insert into public.resources (id, title, kind, url, audience, created_at, updated_at)
select v, 'Webinar replay', 'link', 'https://video.test/replay', 'selected', '2000-01-01', '2000-01-01' from ids where k = 'picked';
insert into public.resource_shares (resource_id, user_id) select v, pg_temp.uid('cust5@a.test') from ids where k = 'picked';
select pg_temp.check((select created_at > '2001-01-01' and updated_at > '2001-01-01' from public.resources
                       where id = (select v from ids where k = 'picked')), 'server stamps resource times');
select pg_temp.expect_error($$insert into public.resources (title, kind, file_path, file_name, mime_type)
                              values ('Bad', 'file', 'elsewhere/x.pdf', 'x.pdf', 'application/pdf')$$,
  'a file path outside <org>/<resource>/ is refused');
select pg_temp.expect_error($$insert into public.resources (title, kind, url, topics) values ('Bad', 'link', 'https://x.test', '{gossip}')$$,
  'unknown topic refused');
select pg_temp.expect_error($$insert into public.resources (title, kind, url) values ('Bad', 'link', 'javascript:alert(1)')$$,
  'non-http link refused');
select pg_temp.expect_error($$insert into public.resources (title, kind, url, mime_type, file_name, file_path)
                              values ('Bad', 'link', 'https://x.test', 'application/pdf', 'x.pdf', 'x')$$,
  'a link can''t also carry a file');
-- Storage: the team uploads into a resource's folder; not into a folder with no resource row.
insert into storage.objects (bucket_id, name) select 'resources', file_path from public.resources where id = (select v from ids where k = 'draft');
select pg_temp.expect_error(format($$insert into storage.objects (bucket_id, name) values ('resources', %L)$$,
                                   public.current_org() || '/' || gen_random_uuid() || '/x.pdf'),
  'no upload into a folder without a resource');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.resources) = 3 and (select count(*) from storage.objects where bucket_id = 'resources') = 2,
  'staff see every resource and file, drafts too');
reset role;

-- ───────────────────────── Client reads follow the audience ─────────────────────────

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((select array_agg(title order by title) from public.resources) = '{"Guide a"}',
  'a client sees published resources, not drafts or ones shared with someone else');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'resources') = 1, 'a client reads only published files');
select pg_temp.check((select count(*) from public.resource_shares) = 0, 'a client sees no one else''s shares');
select pg_temp.expect_error(format($$insert into storage.objects (bucket_id, name) values ('resources', %L)$$,
                                   (select file_path from public.resources limit 1) || '.2'), 'a client can''t upload');
select pg_temp.expect_error($$insert into public.resources (title, kind, url) values ('Mine', 'link', 'https://x.test')$$,
  'a client can''t add a resource');
select pg_temp.expect_error(format($$insert into public.resource_shares (resource_id, user_id) values (%L, auth.uid())$$,
                                   (select v from ids where k = 'picked')), 'a client can''t share a resource with themself');
update public.resources set title = 'pwned' where true;
delete from storage.objects where bucket_id = 'resources';
reset role;
select pg_temp.check(not exists (select 1 from public.resources where title = 'pwned')
                 and (select count(*) from storage.objects where bucket_id = 'resources' and name like pg_temp.org('alpha') || '/%') = 2,
  'a client''s writes change nothing');

select pg_temp.act_as('cust5@a.test');
set role authenticated;
select pg_temp.check((select array_agg(title order by title) from public.resources) = '{"Guide a","Webinar replay"}',
  'a client sees resources shared with them');
reset role;

select pg_temp.act_as('owner@a.test');
set role authenticated;
update public.resources set audience = 'all' where id = (select v from ids where k = 'draft');
reset role;
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.resources) = 2 and (select count(*) from storage.objects where bucket_id = 'resources') = 2,
  'publishing a draft opens it and its file to clients');
reset role;

-- ───────────────────────── Classes ─────────────────────────

select pg_temp.act_as('owner@a.test');
set role authenticated;
with x as (insert into public.classes (title, starts_at, duration_min, location, capacity)
  values ('Small group', now() + interval '1 day', 45, 'Studio', 1) returning id)
insert into ids select 'one', id from x;
with x as (insert into public.classes (title, starts_at, duration_min, location, capacity)
  values ('Earlier', now() - interval '1 minute', 45, 'Studio', 5) returning id)
insert into ids select 'past', id from x;
with x as (insert into public.classes (title, starts_at, duration_min, online_url, capacity, canceled_at)
  values ('Called off', now() + interval '3 days', 30, 'https://meet.test/x', 5, '2000-01-01') returning id)
insert into ids select 'off', id from x;
select pg_temp.check((select canceled_at > '2001-01-01' from public.classes where id = (select v from ids where k = 'off')),
  'server stamps the cancel time');
select pg_temp.expect_error($$insert into public.classes (title, starts_at, duration_min, capacity) values ('Nowhere', now(), 30, 5)$$,
  'a class needs a link or a location');
select pg_temp.expect_error($$insert into public.classes (title, starts_at, duration_min, location, capacity) values ('Zero', now(), 30, 'Gym', 0)$$,
  'capacity at least 1');
select pg_temp.check(public.book_class((select v from ids where k = 'one')) ->> 'reason' = 'not_client', 'the team can''t book');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((public.book_class((select v from ids where k = 'one')) ->> 'ok')::boolean, 'a client books');
select pg_temp.check((public.book_class((select v from ids where k = 'one')) ->> 'already')::boolean, 'booking twice is a no-op');
select pg_temp.check(public.book_class((select v from ids where k = 'past')) ->> 'reason' = 'started', 'no booking after the start');
select pg_temp.check(public.book_class((select v from ids where k = 'off')) ->> 'reason' = 'canceled', 'no booking a canceled class');
select pg_temp.check(public.book_class(gen_random_uuid()) ->> 'reason' = 'not_found', 'unknown class');
select pg_temp.expect_error(format($$insert into public.class_bookings (class_id, user_id) values (%L, auth.uid())$$,
                                   (select v from ids where k = 'past')), 'no direct bookings');
reset role;

select pg_temp.act_as('cust5@a.test');
set role authenticated;
select pg_temp.check(public.book_class((select v from ids where k = 'one')) ->> 'reason' = 'full', 'a full class refuses');
select pg_temp.check((select public.booked_count(c) from public.classes c where id = (select v from ids where k = 'one')) = 1
                 and (select count(*) from public.class_bookings) = 0, 'clients see the count, not who booked');
select pg_temp.check(public.cancel_booking((select v from ids where k = 'one')) ->> 'reason' = 'not_found', 'can''t cancel someone else''s');
reset role;

select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check((public.cancel_booking((select v from ids where k = 'one')) ->> 'ok')::boolean, 'a client cancels');
reset role;
select pg_temp.act_as('cust5@a.test');
set role authenticated;
select pg_temp.check((public.book_class((select v from ids where k = 'one')) ->> 'ok')::boolean, 'the freed place can be booked');
reset role;

-- A booking on a class that has started can't be cancelled.
insert into public.class_bookings (org_id, class_id, user_id) select pg_temp.org('alpha'), v, pg_temp.uid('cust@a.test') from ids where k = 'past';
select pg_temp.act_as('cust@a.test');
set role authenticated;
select pg_temp.check(public.cancel_booking((select v from ids where k = 'past')) ->> 'reason' = 'started', 'no cancelling after the start');
reset role;

select pg_temp.act_as('staff@a.test');
set role authenticated;
select pg_temp.check((select count(*) from public.class_bookings where class_id = (select v from ids where k = 'one')) = 1
                 and (select user_id from public.class_bookings where class_id = (select v from ids where k = 'one')) = pg_temp.uid('cust5@a.test'),
  'the team sees who booked');
reset role;

-- Removing a client removes their bookings and shares.
select pg_temp.act_as('owner@a.test');
set role authenticated;
select public.remove_member(pg_temp.uid('cust5@a.test'));
reset role;
select pg_temp.check(not exists (select 1 from public.class_bookings where user_id = pg_temp.uid('cust5@a.test') and org_id = pg_temp.org('alpha'))
                 and not exists (select 1 from public.resource_shares where user_id = pg_temp.uid('cust5@a.test')),
  'removal cascades to bookings and shares');

\echo 'ALL MATERIALS CHECKS PASSED'
