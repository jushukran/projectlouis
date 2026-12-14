# Embody

Expo (React Native: iPhone, Android and web from one codebase) on Supabase (Postgres, Auth, Storage), with
businesses (organizations), roles, invites and per-business branding built in. Each business sees only its own
data; the database enforces it with row-level security.

## Run it

```bash
nvm use            # Node 24 (Expo SDK 58 needs ≥ 22.13)
npm install
cp .env.example .env   # fill in the Supabase URL and PUBLISHABLE key (scripts/new-app.sh does this)
npx expo start
```

Sign up, then **Start a business**: you become its owner. Invite staff and customers from the Team tab; they join
when they sign up (or accept in the app) with the invited email. The business's public link `/join/<slug>`
lets anyone ask to join (as "waiting for access"); the owner gives them a role.

## Commands

| What | Command |
|---|---|
| Typecheck / lint | `npx tsc --noEmit` · `npx expo lint` |
| DB tests (throwaway Postgres 16+) | `scripts/test-db.sh` |
| Cycle prediction checks (pure TS, Node 22.18+) | `npm run test:cycle` |
| Web build | `npx expo export -p web` |
| Apply migrations (psql, asks for the password) | `scripts/apply-migrations.sh --dry-run`, then without the flag |
| Apply migrations without the DB password | `scripts/sql-editor-bundle.sh <dir>` → paste into the SQL Editor |
| Check a live project from outside (anonymous, read-only) | `scripts/check-supabase.sh` |

## CI/CD

- `.github/workflows/ci.yml`: every pull request runs tsc, lint, a web build and the DB tests.
- `.github/workflows/deploy-web.yml`: every push to `main` publishes the web app to GitHub Pages. Needs the
  repository variables `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (publishable key) and Pages
  source "GitHub Actions". `experiments.baseUrl` in `app.json` must be `/<repo name>`.
- `eas-update.yml` / `eas-build.yml` (optional, manual): over-the-air updates and native builds on EAS. Need
  `eas init`, `eas update:configure` and the `EXPO_TOKEN` secret.

## Subscriptions (optional)

Off by default. To make lapsed businesses read-only: in the SQL Editor
`update public.platform_settings set subscriptions_enabled = true where id;` and set `EXPO_PUBLIC_SUBSCRIPTIONS=on`.
New businesses get a trial; `comped` businesses never lapse. A billing Edge Function (Stripe Checkout + webhook)
writes subscription state through the service-role-only `set_billing_customer` / `set_org_subscription`.

See `CLAUDE.md` for the architecture and the rules every change must keep.
