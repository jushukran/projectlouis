# Load-testing plan

Plan only. **Never point a load test at the live project (`pcgdfcqmwnomcmsbkrpg`)**: it holds real clients' health
and cycle data, and the test would also burn its plan quotas. Every run goes to a separate staging project.

## 1. Realistic scale

| Stage | Businesses | Clients per business | Peak concurrent users | Notes |
| --- | --- | --- | --- | --- |
| Now | 1 coach (+0–2 assistant coaches) | 10–50 | 5–15 | Morning and evening workout peaks, a Monday check-in peak |
| Year 1 | 1 | 100–300 | 30–60 | Class launch: up to 100 clients open the app within 2 minutes of a "class open" message |
| Later | 10–200 coaches | 50–300 each | 300–2,000 | RLS cost grows with rows per org, not with org count: `org_id` leads every hot index |

Load profile per active client per day (an estimate to check against real data after launch): 1 app open, about 5
reads per screen, 1 workout of about 20 `log_set` calls (3–5 days a week), 1 cycle log, 0–1 activity, 1 health sync
(30 days on the first sync), and a weekly check-in with 0–3 photos.

**Targets:** design for 3× the "Later" peak (6,000 virtual users, VUs), spread over 200 orgs, so the test runs ahead
of real growth.

## 2. Hot paths

### RPCs (`security definer`, owned by `app_definer`, so RLS runs inside them)

| RPC | Why it's hot | What to watch |
| --- | --- | --- |
| `log_set`, `start_workout`, `finish_workout` | The most frequent write: about 20 per workout | Insert latency, `premium_ok` / `has_entitlement` per call |
| `book_class`, `cancel_booking` | Locks the class row with `FOR UPDATE` for capacity | Lock waits, and the overbooking invariant (see the last-place scenario) |
| `challenge_leaderboard()` | Aggregates ticks, workouts, check-ins or distance for every participant | Plan shape as participants × days grow |
| `tick_challenge`, `join_challenge` | Spikes when a challenge starts | Contention on unique keys |
| `submit_check_in`, `reply_check_in` | Monday peak | Week calculation in the org's timezone |
| `log_cycle_day`, `save_cycle_settings` | Daily | Upsert on (org, user, day) |
| `import_health` | Large payloads (30 days plus workouts on first sync) | Payload size, time per item, statement timeout |
| `log_activity` | Polylines of up to 200k characters | Row size, TOAST, egress on reads |
| `save_client_profile`, `create_organization`, `join_org`, `accept_invite` | Onboarding bursts | Trigger chain (`guard_profile`, `make_tenant_table` policies) |
| `client_flags()` (invoker) | Coach dashboard: scans check-ins, sessions and metrics for every client | Cost grows with the number of clients: the main single-coach risk |
| `my_access()`, `locked_content()`, `booked_count(classes)` | Called on most screen loads | Called often, so small costs add up |

### RLS-heavy reads (PostgREST)

Each request runs the RESTRICTIVE `org_scope` policy (`current_org()` reads `profiles` and `org_members`) plus
the table's own policies (`is_team()`, `share_with_team`, `premium_ok(access, …)`, audience/share joins).

- Clients tab: `org_members` + `client_profiles` + flags for every client.
- Exercise library and programs: `exercises` (hundreds per org), `programs → workouts → workout_exercises` embeds.
- Resources and classes lists with `audience = selected` (joins `resource_shares` / `challenge_shares`).
- Message thread: `messages (org_id, client_id, created_at)`.
- Team views of `cycle_days`, `health_days`, `activities` (sharing checks for each row).

Check with `auth.uid()`, `current_org()` and `my_role()` in a policy that they are evaluated once per statement
(wrapped as `(select current_org())`), not once per row. This is the most common Supabase RLS slowdown.

### Storage

- `resources` (private, 20 MB, PDFs and images): signed-URL creation, then download egress. Hot after a coach shares a
  guide with everyone.
- `progress-photos` (private, 10 MB): uploads on check-in day, and the coach reading thumbnails of many clients. Each
  read runs a storage policy that looks up the `progress_photos` row.

## 3. Tool and environment

- **k6** (open source, scripts in JS) driving supabase-js-compatible HTTP calls: `POST /auth/v1/token`,
  `POST /rest/v1/rpc/<fn>`, `GET /rest/v1/<table>?select=…`, `/storage/v1/object/sign/…`. Keep the scripts in
  `loadtest/` (not shipped in the app bundle).
- **Staging project**: a new Supabase project on the same plan and compute size as live, with
  `scripts/apply-migrations.sh` run against it. Its URL and key come from environment variables only (`K6_SB_URL`,
  `K6_SB_KEY`). The script aborts unless the URL contains the staging ref, and it refuses the live ref by name.
- **Seed** (SQL against staging, service role, never from the app): 200 orgs, each with 1 owner, 1 staff and 50–300
  clients; the 34 starter exercises plus 200; 3 programs; 90 days of history (sessions, set logs, cycle days,
  health days, activities); 2 active challenges; classes with capacity 10–20. Users are created through the GoTrue
  admin API with known test passwords stored only in the k6 environment.
- Run k6 from a machine in the same region as the project (a cloud VM), not a home connection, so latency
  measures the database and not Wi-Fi.
- Turn off email confirmation and rate-limit-heavy auth hooks on staging, or the sign-up scenario measures the SMTP
  limits instead of the database.

## 4. Scenarios

Each scenario runs as a smoke test (5 VUs, 1 min), then at the target load (ramp over 5 min, hold 15 min), then a
spike (0 → peak in 30 s), and finally a soak test (target load for 2 h) for leaks and autovacuum.

1. **Sign-up and onboarding**: sign up with `org_slug` metadata (open sign-up on), sign in, `save_client_profile` in
   3 drafts then submit, `log_cycle_day`. Mix: 5% of traffic, a burst of 200 sign-ups in 2 min (an Instagram post).
2. **Workout logging**: `my_access` → load the program embed → `start_workout` → 20 × `log_set` (1 every 30–90 s,
   compressed to 1–3 s in the test) → `finish_workout`. Mix: 40% of traffic. Morning peak shape.
3. **Leaderboards**: `challenge_leaderboard()` for challenges with 50, 300 and 1,000 participants after 30 days of
   ticks; 1 call per app open plus pull-to-refresh. Mix: 15%. Run alongside `tick_challenge` at challenge start.
4. **Class booking, last place**: a class with 1 place left; 100 VUs call `book_class` in the same second (a
   k6 `shared-iterations` executor started at the same moment). **Pass:** exactly one `{ok:true}`, 99 refusals with a
   reason (`{ok:false}`, not 5xx), `booked_count` = capacity afterwards, no deadlock in the logs. Repeat with
   `cancel_booking` racing `book_class`. This also covers the concurrency test the backlog lists as missing.
5. **Check-ins**: Monday peak, `submit_check_in` with 0–3 photo uploads (signed upload URL, 1–3 MB JPEG), then the
   coach replies (`reply_check_in`) and opens the Clients tab (`client_flags()`) every 30 s. Mix: 15%.
6. **Coach dashboard**: for an org with 300 clients, the Clients tab + one `/client/[id]` (progress, cycle, activity
   tabs) per 10 s per coach. Mix: 5%. This scenario finds the single-coach limit.
7. **Background mix**: library and class lists, message threads, `import_health` (30-day first sync for 10% of
   VUs), `log_activity` with a 50k-character polyline. Mix: the remaining 20%.

**Isolation check during load:** a share of VUs sends cross-org requests (another org's ids in RPC parameters and
filters). Every one must return empty results or `{ok:false}`; any foreign row returned fails the run. RLS must hold
under load as well as in `03_cross_org_test.sql`.

## 5. Metrics and pass thresholds

| Metric | Threshold (at target load) |
| --- | --- |
| `http_req_failed` (5xx + network) | < 0.1% (expected refusals are 200 with `ok:false`, counted apart) |
| PostgREST reads p95 / p99 | < 300 ms / < 800 ms |
| Hot RPC writes (`log_set`, `tick_challenge`, `log_cycle_day`) p95 | < 250 ms |
| `book_class` p95 during the last-place race | < 1 s, correctness as in scenario 4 |
| `challenge_leaderboard()` p95 at 300 participants | < 500 ms |
| `client_flags()` p95 at 300 clients | < 800 ms |
| `import_health` (30 days) p95 | < 3 s |
| Storage signed URL p95 | < 400 ms; upload 2 MB p95 < 3 s |
| Database CPU (Supabase reports) | < 70% sustained, < 90% at spike peak |
| Connections | Under 80% of the pooler limit; no `remaining connection slots` errors |
| Cache hit rate (index + table) | > 99% |
| Lock waits | No lock waits over 1 s outside `book_class`; no deadlocks |

In k6, set these as `thresholds` so a run fails automatically, and tag requests by scenario and RPC to get p95
values per RPC.

## 6. Index and `EXPLAIN` checks

Run on the seeded staging database as a client and as a coach, with RLS on
(`set role authenticated; set request.jwt.claims = '{"sub":"<uuid>","role":"authenticated"}';`), never as
`postgres`, which skips RLS and gives a misleading plan.

- `explain (analyze, buffers)` for each hot read and each statement inside the hot RPCs (copy the queries from the
  function bodies). Look for `Seq Scan` on tables with more than 10k rows, per-row `SubPlan`s from policy functions,
  and sorts that spill to disk.
- Indexes that exist (check they're used): `workout_sessions (org_id, user_id, started_at desc)`,
  `activities (org_id, user_id, started_at desc)`, `messages (org_id, client_id, created_at)`,
  `progress_photos (org_id, user_id, taken_on desc)`, `classes (org_id, starts_at)`, `set_logs (workout_exercise_id)`,
  and the `(org_id)` index plus `unique (org_id, id)` that `make_tenant_table` adds.
- Likely gaps to confirm: `challenge_ticks` by (challenge, user, day) for the leaderboard; `check_ins` by
  (org, user, week) for `client_flags`; `body_metrics` by (org, user, day desc); `class_bookings` by
  (class_id); `cycle_days` and `health_days` by (org, user, day desc) (the unique keys may already cover them; check
  the column order); `set_logs` by `session_id` if the program views aggregate by session.
- `pg_stat_statements`: after each run, list the top 20 by total time and mean time and keep them with the run results.
  `index_advisor` (a Supabase extension) on those queries.
- Each new index goes in a migration, with a test in `supabase/tests/` and `scripts/test-db.sh`, like any other change.

## 7. Supabase plan limits to check

Check the current numbers on supabase.com/pricing and in the project's Settings before the run. The values below
are planning assumptions and may be out of date.

- **Free plan**: about 500 MB database, 1 GB storage, 5 GB egress, 50k monthly active users, and projects pause
  after a week of inactivity. Not enough for real clients and photos: live should be on Pro before launch.
- **Pro plan**: about 8 GB database and 100 GB storage included, 250 GB egress, 100k MAU, then pay per use. A spend
  cap is on by default: with it on, going over a quota restricts the project instead of billing.
- **Compute size** sets the connection limits (direct and pooler) and RAM: Micro is the default on Pro. Find the
  smallest size that passes section 5, and record the headroom.
- **Auth rate limits** (sign-ups, sign-ins and emails per hour) are separate from database capacity: staging needs
  them raised, and live keeps them (the sign-up scenario only proves the database side).
- **Storage**: file size limits per bucket (20 MB / 10 MB here) and egress. Photo-heavy coach views cost the most
  egress, so a thumbnail transform or a smaller upload size may be needed before the plan does.
- **Realtime** is not used today, so it doesn't count yet. Edge Functions (planned for Stripe/Strava webhooks) have
  invocation limits to add when they ship.

## 8. Running and reporting

1. Create the staging project, apply migrations, seed it, and turn off email confirmation.
2. Smoke-test all scenarios at 5 VUs, then fix any correctness failure before load.
3. Run the target load, the spike and the soak test. Export the k6 summary and `pg_stat_statements` results, and
   screenshot the Supabase CPU, memory and connection graphs.
4. Write the results (date, plan, compute size, p95 values, failures, fixes) in `docs/load-testing-results.md`.
5. Delete the staging project or pause it. It holds only seeded test data, but it still counts toward the bill.
