#!/usr/bin/env bash
# Checks a live Supabase project from the outside, as an anonymous visitor, using the URL and key in
# .env. Read-only: it never signs up, writes, or uses a secret key.
#
# It confirms: the key works; every app table exists and shows nothing to anonymous visitors (RLS);
# key functions exist but refuse anonymous callers; and reports the email-confirmation setting.
#
# Usage: scripts/check-supabase.sh        Exit code 0 = all good.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "No .env found. Copy .env.example to .env and fill in your project URL and publishable key." >&2
  exit 1
fi
URL="$(grep -E '^EXPO_PUBLIC_SUPABASE_URL=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r')"
KEY="$(grep -E '^EXPO_PUBLIC_SUPABASE_KEY=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r')"
URL="${URL%/}"
if [[ -z "$URL" || -z "$KEY" || "$URL" == *your-project-ref* || "$KEY" == *xxx* ]]; then
  echo "Fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY in .env first." >&2
  exit 1
fi

# The app bundles this key for everyone to read: refuse anything that bypasses row-level security.
if [[ "$KEY" == sb_secret_* ]]; then
  echo "STOP: .env holds a SECRET key (sb_secret_…). Use the publishable key (sb_publishable_…) instead," >&2
  echo "and rotate the secret key in the dashboard if this file was ever shared or committed." >&2
  exit 1
fi
AUTH_HEADER=()
if [[ "$KEY" == eyJ* ]]; then
  payload="$(cut -d. -f2 <<<"$KEY" | tr '_-' '/+')"
  while (( ${#payload} % 4 )); do payload+="="; done
  role="$(base64 -d <<<"$payload" 2>/dev/null | grep -o '"role" *: *"[a-z_]*"' | grep -o '[a-z_]*"$' | tr -d '"')"
  if [[ "$role" == "service_role" ]]; then
    echo "STOP: .env holds the service_role key. Use the anon/publishable key instead, and rotate" >&2
    echo "the service_role key if this file was ever shared or committed." >&2
    exit 1
  fi
  # Legacy anon keys are JWTs and also go in Authorization; publishable keys must not.
  AUTH_HEADER=(-H "Authorization: Bearer $KEY")
fi

PASS=0
FAIL=0
ok()   { echo "ok    $*"; PASS=$((PASS + 1)); }
bad()  { echo "FAIL  $*"; FAIL=$((FAIL + 1)); }
note() { echo "note  $*"; }

# request METHOD PATH [BODY] → sets STATUS and BODY
request() {
  local method="$1" path="$2" data="${3:-}" out
  if [[ -n "$data" ]]; then
    out="$(curl -sS -m 20 -X "$method" "$URL$path" -H "apikey: $KEY" ${AUTH_HEADER[@]+"${AUTH_HEADER[@]}"} \
           -H 'Content-Type: application/json' --data "$data" -w $'\n%{http_code}' 2>&1)" || { STATUS=000; BODY="$out"; return; }
  else
    out="$(curl -sS -m 20 -X "$method" "$URL$path" -H "apikey: $KEY" ${AUTH_HEADER[@]+"${AUTH_HEADER[@]}"} -w $'\n%{http_code}' 2>&1)" \
      || { STATUS=000; BODY="$out"; return; }
  fi
  STATUS="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

echo "Checking $URL"

request GET /auth/v1/settings
if [[ "$STATUS" == 200 ]]; then
  ok "project reachable and key accepted"
  if grep -q '"mailer_autoconfirm" *: *true' <<<"$BODY"; then
    note "email confirmation is OFF (fine for testing; turn it on before real customers sign up)"
  else
    note "email confirmation is ON: new users must click the emailed link before signing in"
  fi
  if grep -q '"disable_signup" *: *true' <<<"$BODY"; then
    bad "sign-ups are disabled (Authentication → Sign In / Providers → allow new users)"
  fi
else
  bad "auth settings returned HTTP $STATUS. Check the URL and key. ${BODY:0:200}"
  echo "Stopping: nothing else can be checked without a working key."
  exit 1
fi

# Every table in supabase/migrations. Add yours here as you create them.
TABLES=(profiles organizations org_members org_invites org_subscriptions platform_settings client_profiles
        exercises programs workouts workout_exercises program_assignments workout_sessions set_logs
        cycle_settings cycle_days cycle_guidance resources resource_shares classes class_bookings
        goals body_metrics progress_photos check_ins messages
        challenges challenge_shares challenge_participants challenge_ticks leaderboard_privacy
        client_entitlements activities activity_routes activity_settings health_days client_coaches)
for t in "${TABLES[@]}"; do
  request GET "/rest/v1/$t?select=*&limit=1"
  if [[ "$STATUS" == 200 && "$BODY" == "[]" ]]; then
    ok "table $t exists and shows nothing to anonymous visitors"
  elif [[ "$STATUS" == 200 ]]; then
    bad "table $t is readable anonymously! Row-level security is not protecting it: ${BODY:0:120}"
  elif grep -q 'PGRST205\|does not exist\|Could not find the table' <<<"$BODY"; then
    bad "table $t is missing; run scripts/apply-migrations.sh"
  else
    bad "table $t: HTTP $STATUS ${BODY:0:160}"
  fi
done

# Each function must exist (not PGRST202) and refuse anonymous callers.
check_rpc() {
  local fn="$1" args="$2"
  request POST "/rest/v1/rpc/$fn" "$args"
  if grep -q 'PGRST202\|Could not find the function' <<<"$BODY"; then
    bad "function $fn is missing; run scripts/apply-migrations.sh"
  elif [[ "$STATUS" == 401 || "$STATUS" == 403 ]] || grep -q '42501\|permission denied' <<<"$BODY"; then
    ok "function $fn exists and refuses anonymous callers"
  else
    bad "function $fn answered an anonymous caller (HTTP $STATUS): ${BODY:0:160}"
  fi
}
check_rpc create_organization '{"p_name":"x","p_slug":"x","p_timezone":"UTC"}'
check_rpc create_invite '{"p_email":"x@example.com","p_role":"staff"}'
check_rpc save_client_profile '{"p_answers":{},"p_submit":false}'
check_rpc assign_program '{"p_client":"00000000-0000-0000-0000-000000000000","p_program":null}'
check_rpc start_workout '{"p_workout":"00000000-0000-0000-0000-000000000000"}'
check_rpc log_set '{"p_session":"00000000-0000-0000-0000-000000000000","p_entry":"00000000-0000-0000-0000-000000000000","p_set_no":1,"p_reps":1,"p_load_kg":null,"p_seconds":null,"p_done":true}'
check_rpc finish_workout '{"p_session":"00000000-0000-0000-0000-000000000000"}'
check_rpc seed_exercises '{}'
check_rpc save_cycle_settings '{"p_status":"regular","p_reason":null,"p_share":true}'
check_rpc log_cycle_day '{"p_day":"2026-01-01","p_flow":"light","p_symptoms":[],"p_mucus":null,"p_lh_test":null,"p_bbt_c":null}'
check_rpc seed_cycle_guidance '{}'
check_rpc book_class '{"p_class":"00000000-0000-0000-0000-000000000000"}'
check_rpc cancel_booking '{"p_class":"00000000-0000-0000-0000-000000000000"}'
check_rpc log_body_metrics '{"p_day":"2026-01-01","p_weight_kg":60,"p_body_fat_pct":null,"p_waist_cm":null,"p_hips_cm":null,"p_chest_cm":null,"p_arm_cm":null,"p_thigh_cm":null}'
check_rpc submit_check_in '{"p_energy":3,"p_sleep":3,"p_stress":3,"p_mood":3,"p_nutrition":3,"p_workouts":"all","p_note":null}'
check_rpc reply_check_in '{"p_check_in":"00000000-0000-0000-0000-000000000000","p_reply":"x"}'
check_rpc send_message '{"p_client":null,"p_body":"x"}'
check_rpc client_flags '{}'
check_rpc org_today '{}'
check_rpc join_challenge '{"p_challenge":"00000000-0000-0000-0000-000000000000"}'
check_rpc leave_challenge '{"p_challenge":"00000000-0000-0000-0000-000000000000"}'
check_rpc tick_challenge '{"p_challenge":"00000000-0000-0000-0000-000000000000"}'
check_rpc set_leaderboard_privacy '{"p_hide":true}'
check_rpc challenge_leaderboard '{"p_challenge":"00000000-0000-0000-0000-000000000000"}'
check_rpc my_access '{}'
check_rpc locked_content '{}'
check_rpc has_entitlement '{"p_feature":"programs"}'
check_rpc set_paywall '{"p_on":false}'
check_rpc comp_client '{"p_client":"00000000-0000-0000-0000-000000000000","p_feature":"premium","p_days":30}'
check_rpc end_comp '{"p_client":"00000000-0000-0000-0000-000000000000","p_feature":"premium"}'
check_rpc log_activity '{"p_type":"run","p_source":"manual","p_started_at":"2026-01-01T00:00:00Z","p_duration_s":60,"p_distance_m":null,"p_note":null,"p_route":null}'
check_rpc delete_activity '{"p_activity":"00000000-0000-0000-0000-000000000000"}'
check_rpc set_activity_sharing '{"p_share_routes":false}'
check_rpc import_health '{"p_source":"apple_health","p_workouts":[],"p_days":[]}'
check_rpc set_health_sharing '{"p_share":true}'
check_rpc clear_health_days '{}'
check_rpc assign_coach '{"p_client":"00000000-0000-0000-0000-000000000000","p_coach":null}'
check_rpc team_insights '{"p_days":30}'
check_rpc my_client_ids '{}'
check_rpc sees_client '{"p_user":"00000000-0000-0000-0000-000000000000"}'
check_rpc delete_my_account '{}'
check_rpc set_org_subscription '{"p_customer":"cus_x","p_subscription":"sub_x","p_status":"active","p_trial_end":null,"p_period_end":null}'

# The one function anonymous visitors may call: a business's public page.
request POST /rest/v1/rpc/org_public '{"p_slug":"no-such-business"}'
if [[ "$STATUS" == 200 && "$BODY" == "[]" ]]; then
  ok "org_public answers anonymous visitors (public business page)"
else
  bad "org_public: HTTP $STATUS ${BODY:0:160}"
fi

echo
echo "$PASS passed, $FAIL failed."
if (( FAIL == 0 )); then
  echo "Next: npx expo start, sign up, then Start a business: its creator becomes the owner."
fi
(( FAIL == 0 ))
