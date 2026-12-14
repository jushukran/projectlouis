#!/usr/bin/env bash
# Writes each pending-or-not migration as a file ready to paste into the Supabase SQL Editor, for when
# connecting with psql isn't an option. Each output file runs in one transaction, refuses to run if its
# version is already recorded, and records itself in supabase_migrations.schema_migrations (the table
# scripts/apply-migrations.sh and the Supabase CLI use), so the two routes never double-apply.
#
# Usage: scripts/sql-editor-bundle.sh <output-dir>
# Also writes <output-dir>/ALL.sql: every migration in order, for a brand-new project (one paste).
# Copy a file to the clipboard as UTF-8 (plain pbcopy without a UTF-8 locale garbles non-ASCII):
#   LANG=en_US.UTF-8 LC_CTYPE=UTF-8 pbcopy < <output-dir>/<file>.sql
# After pasting, check the editor holds exactly the file: in the browser console
#   crypto.subtle.digest('SHA-256', new TextEncoder().encode(window.monaco.editor.getModels()[0].getValue(1)))
# against `shasum -a 256 <file>`. Click Run (not cmd+Enter) and answer the confirm dialog.
# The editor will offer to enable RLS on supabase_migrations.schema_migrations; either choice is safe
# (that schema isn't exposed through the API).
set -euo pipefail

OUT="${1:?usage: scripts/sql-editor-bundle.sh <output-dir>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$OUT"
: > "$OUT/ALL.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  base="$(basename "$f" .sql)"
  version="${base%%_*}"
  name="${base#*_}"
  {
    echo "-- Migration $base (wrapped for the SQL Editor: one transaction, applied once)"
    echo "begin;"
    echo "create schema if not exists supabase_migrations;"
    echo "create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);"
    echo "do \$guard\$ begin if exists (select 1 from supabase_migrations.schema_migrations where version = '$version') then raise exception 'already applied: $base'; end if; end \$guard\$;"
    cat "$f"
    echo
    echo "insert into supabase_migrations.schema_migrations (version, name) values ('$version', '$name');"
    echo "commit;"
  } > "$OUT/$base.sql"
  cat "$OUT/$base.sql" >> "$OUT/ALL.sql"
  echo "$OUT/$base.sql  sha256 $(shasum -a 256 "$OUT/$base.sql" | cut -c1-16)…"
done
echo "$OUT/ALL.sql  sha256 $(shasum -a 256 "$OUT/ALL.sql" | cut -c1-16)…  (all of the above, in order)"
