#!/usr/bin/env bash
# Applies every migration to a throwaway local Postgres and runs the access-rule checks.
# Usage: scripts/test-db.sh            (needs Postgres 16+ server binaries: initdb, pg_ctl, psql)
# Env:   PG_BIN (binary dir; auto-detected), PG_TEST_PORT (default 54329)
# Each supabase/tests/NN_*_test.sql runs in its own psql session after _helpers.sql, in filename order,
# against the same database (later files see earlier files' data).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -z "${PG_BIN:-}" ]]; then
  for d in "$(pg_config --bindir 2>/dev/null || true)" /Library/PostgreSQL/1{7,6}/bin /opt/homebrew/opt/postgresql@1{7,6}/bin \
           /usr/lib/postgresql/1{7,6}/bin; do
    if [[ -n "$d" && -x "$d/initdb" ]]; then PG_BIN="$d"; break; fi
  done
fi
if [[ -z "${PG_BIN:-}" || ! -x "$PG_BIN/initdb" ]]; then
  echo "Postgres server binaries not found. Install Postgres 16+ or set PG_BIN to the directory with initdb." >&2
  exit 1
fi

WORK="$(mktemp -d)"
PORT="${PG_TEST_PORT:-54329}"
cleanup() { "$PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

"$PG_BIN/initdb" -D "$WORK/data" -U postgres --auth=trust >/dev/null
"$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null

PSQL=("$PG_BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -X -q)

"${PSQL[@]}" -f "$ROOT/supabase/tests/auth_stub.sql"
for m in "$ROOT"/supabase/migrations/*.sql; do
  echo "applying $(basename "$m")"
  "${PSQL[@]}" -f "$m"
done
checks=0
for t in "$ROOT"/supabase/tests/[0-9]*_test.sql; do
  echo "running $(basename "$t")"
  out="$("${PSQL[@]}" -f "$ROOT/supabase/tests/_helpers.sql" -f "$t" 2>&1)" || { echo "$out" | grep -v 'NOTICE:  ok ' >&2; exit 1; }
  n="$(grep -c 'NOTICE:  ok ' <<<"$out" || true)"
  checks=$((checks + n))
  grep -v 'NOTICE:  ok ' <<<"$out" || true
done
echo "ALL DB TESTS PASSED ($checks checks)"
