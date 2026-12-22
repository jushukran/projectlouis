#!/usr/bin/env bash
# Decides whether the preview branch holds visual changes only. deploy-web.yml runs MAIN's copy of this before it
# builds the preview, so a branch can't loosen its own rules. It is an allowlist: anything it doesn't know is refused.
# Usage: scripts/preview-guard.sh [base] [head]   (default: origin/main HEAD)   Exit code 0 = visual only.
set -euo pipefail

BASE="${1:-origin/main}"
HEAD="${2:-HEAD}"
MAX_IMAGE_BYTES=500000
FAIL=0
bad() { echo "BLOCKED  $*"; FAIL=1; }

# Lines touching data, network, access rules or globals are not visual, whatever file they are in.
LOGIC='supabase|\.(rpc|from|insert|update|upsert|delete|storage|auth)\(|\.(auth|storage)\.|fetch\(|XMLHttpRequest|WebSocket|sendBeacon'
LOGIC="$LOGIC"'|eval\(|Function\(|process\.env|globalThis|window\.|document\.|localStorage|AsyncStorage|SecureStore'
LOGIC="$LOGIC"'|https?:|["'"'"'(`]//|dangerouslySet|Linking|WebView|<script|<iframe'
LOGIC="$LOGIC"'|isOwner|isTeam|isStaff|[^A-Za-z]role[^A-Za-z]|entitle|paywall|locked|useAuth|signOut|signIn'
IMPORT='(from |import |require\()["'"'"']'
IMPORT_OK='["'"'"'](react|react-native|react-native-reanimated|react-native-svg|react-native-safe-area-context|expo-image|expo-linear-gradient|expo-blur|@react-native-vector-icons/lucide|@/components/[a-z-]+|@/constants/theme|@/hooks/[a-z-]+)["'"'"']'

MB="$(git merge-base "$BASE" "$HEAD")"
CHANGES="$(git diff --raw --no-renames --no-abbrev "$MB" "$HEAD")"
if [[ -z "$CHANGES" ]]; then echo "No changes from $BASE."; exit 0; fi

while IFS=$'\t' read -r meta path; do
  read -r _ mode _ blob status <<<"$meta"
  if [[ "$status" != A && "$status" != M ]]; then bad "$path: only adding or editing files is allowed ($status)"; continue; fi
  if [[ "$mode" != 100644 ]]; then bad "$path: not a plain file (mode $mode)"; continue; fi
  case "$path" in
    src/components/account-button.tsx|src/components/client-premium.tsx|src/components/invites.tsx|\
    src/components/paywall.tsx|src/components/subscription.tsx)
      bad "$path: accounts, invites and payments need the owner"; continue ;;
    assets/images/*.png|assets/images/*.jpg|assets/images/*.jpeg|assets/images/*.webp)
      if (( $(git cat-file -s "$blob") > MAX_IMAGE_BYTES )); then bad "$path: image over $MAX_IMAGE_BYTES bytes"; fi
      continue ;;
    src/components/*.tsx|src/constants/theme.ts|src/global.css|src/app/home.tsx|src/app/welcome.tsx|\
    'src/app/client/[id].tsx'|'src/app/program/[id].tsx'|'src/app/workout/[id].tsx') ;;
    *) bad "$path: not a visual file"; continue ;;
  esac
  lines="$(git diff --no-ext-diff --no-textconv --text --no-renames -U0 "$MB" "$HEAD" -- ":(literal)$path" \
             | sed -n '/^@@/,$p' | grep -E '^[+-]' || true)"
  hits="$(grep -E "$LOGIC" <<<"$lines" || true)"
  imports="$(grep -E "$IMPORT" <<<"$lines" | grep -vE "$IMPORT_OK" || true)"
  if [[ -n "$hits$imports" ]]; then
    bad "$path: changes more than looks:"
    printf '%s\n%s\n' "$hits" "$imports" | sed '/^$/d' | cut -c1-160 | head -5
  fi
done <<<"$CHANGES"

if (( FAIL )); then exit 1; fi
echo "Visual changes only: $(wc -l <<<"$CHANGES" | tr -d ' ') file(s)."
