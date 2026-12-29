#!/usr/bin/env bash
# Runs the Maestro suite in a fixed order against the installed app.
# Flows share state (logged-in account, the DM with "Android Simulator"),
# so order matters and each flow runs as its own `maestro test` call.
# Every flow runs even if an earlier one fails; teardown always runs.
# Requires SUPABASE_URL and SUPABASE_KEY (publishable) in the environment.
set -uo pipefail

# Sign-up needs a confirmed email, so the run's account is a throwaway inbox
# that maestro/scripts/confirm-email.js can read. Created here, not in a flow,
# because every flow is its own `maestro test` call and needs the address.
# mail.tm first (free, no quota), then testmail.app (100 emails a month).
ACCOUNT="sdchat-ci-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-0}-$RANDOM"

mailtm_inbox() {
  local api=https://api.mail.tm domain
  domain=$(curl -fsS --max-time 20 "$api/domains" | jq -er '.["hydra:member"][0].domain') || return 1
  EMAIL="$ACCOUNT@$domain"
  INBOX_PASSWORD=$(openssl rand -hex 16)
  curl -fsS --max-time 20 -X POST "$api/accounts" -H 'Content-Type: application/json' \
    -d "{\"address\":\"$EMAIL\",\"password\":\"$INBOX_PASSWORD\"}" > /dev/null
}

# Any tag is an inbox here, so nothing to create; the API key is what reads it.
testmail_inbox() {
  [[ -n "${TESTMAIL_NAMESPACE:-}" && -n "${TESTMAIL_API_KEY:-}" ]] || {
    echo "::warning::TESTMAIL_NAMESPACE / TESTMAIL_API_KEY are not set; cannot use testmail.app."
    return 1
  }
  curl -fsS --max-time 20 "https://api.testmail.app/api/json?apikey=$TESTMAIL_API_KEY&namespace=$TESTMAIL_NAMESPACE&limit=1" \
    | jq -e '.result == "success"' > /dev/null || return 1
  EMAIL="$TESTMAIL_NAMESPACE.$ACCOUNT@inbox.testmail.app"
  INBOX_PASSWORD=$TESTMAIL_API_KEY
}

mailtm_inbox || { echo "mail.tm is not available, trying testmail.app"; testmail_inbox; } || {
  echo "::error::Neither mail.tm nor testmail.app is available; cannot create a confirmable test account."
  exit 1
}
# Random, because sign-up refuses passwords from known breaches (security #14).
PASSWORD="Aa1-$(openssl rand -hex 12)"
echo "CI account: $EMAIL"

OUT=maestro-results
mkdir -p "$OUT"

# System popups ("Pixel Launcher isn't responding") cover the app on a slow
# runner. Stop new ones and close any already open; the log still has them.
adb shell settings put global hide_error_dialogs 1
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null

# Keep the device log: a release build shows no red screen, so crashes and
# JS errors ("AndroidRuntime", "ReactNativeJS") only show up here.
adb logcat -c
adb logcat -v time > "$OUT/logcat.txt" 2>&1 &
LOGCAT_PID=$!
trap 'kill "$LOGCAT_PID" 2>/dev/null' EXIT

# Not run in CI:
#   login.yaml, login-ios.yaml     need a dev-client build (login-ios) and
#                                  an account whose keys are already on the device
#   send-images.yaml, send-files.yaml,
#   create-account-with-picture.yaml
#                                  pick specific files from the device's gallery
#   create-account-without-picutre-enable-biometric-authentication.yaml
#                                  needs an enrolled fingerprint
#   forgot-password.yaml           sends one more email and changes the password
#   signup-unconfirmed.yaml, delete-account.yaml
#                                  register extra throwaway accounts
FLOWS=(
  maestro/send-messages.yaml
  maestro/send-reaction.yaml
  maestro/close-reaction-panel.yaml
  maestro/edit-message.yaml
  maestro/forward-message.yaml
  maestro/forward-cancel-then-send.yaml
  maestro/delete-message.yaml
  maestro/interactive-users.yaml
  maestro/search-bar.yaml
  maestro/delete-chat.yaml # also runs create-group-chat and rename-group-chat
  maestro/toggle-darkmode.yaml
  maestro/security-backup.yaml
  maestro/change-display-name.yaml
  maestro/change-password-mismatch.yaml
  maestro/change-password.yaml
  maestro/forgot-password-form.yaml
  maestro/offline-mode.yaml
  # Last: if one fails signed out, only the other one is affected.
  maestro/sign-out.yaml
  maestro/remembered-account.yaml
)

run_flow() {
  local flow=$1 name
  name=$(basename "$flow" .yaml)
  echo "::group::$name"
  maestro test "$flow" \
    -e MAESTRO_EMAIL="$EMAIL" -e MAESTRO_PASSWORD="$PASSWORD" -e MAESTRO_USER="$USER" \
    -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" \
    -e MAESTRO_INBOX_PASSWORD="$INBOX_PASSWORD" \
    -e MAESTRO_SUPABASE_URL="$SUPABASE_URL" -e MAESTRO_SUPABASE_KEY="$SUPABASE_KEY" \
    --format junit --output "$OUT/$name.xml" \
    --test-output-dir "$OUT/$name"
  local status=$?
  echo "::endgroup::"
  return $status
}

failed=()

# One retry: the app sometimes crashes natively on its first start (GWP-ASan in
# Hermes). The flow clears the app's data, and signing up again is safe.
if ! run_flow maestro/ci/setup-account.yaml && ! run_flow maestro/ci/setup-account.yaml; then
  echo "::error::Account setup failed; skipping the suite."
  exit 1
fi

# Flows chat with these seeded users, so they must already exist in profiles.
SEED_USERS=("Testing" "Android Simulator")
seed_filter=$(printf '"%s",' "${SEED_USERS[@]}")
seed_filter=${seed_filter// /%20} # curl rejects raw spaces in URLs
found=$(curl -fsS "$SUPABASE_URL/rest/v1/profiles?select=displayname&displayname=in.(${seed_filter%,})" \
  -H "apikey: $SUPABASE_KEY" -H "Authorization: Bearer $SUPABASE_KEY" | jq -r '.[].displayname') || {
  echo "::error::Could not query Supabase profiles for seed users."
  exit 1
}
for user in "${SEED_USERS[@]}"; do
  grep -qx "$user" <<<"$found" || {
    echo "::error::Seed user '$user' not found in Supabase profiles; skipping the suite."
    exit 1
  }
done

# FPS/CPU/RAM pass (documentation/testing/performance.md), run on the freshly
# signed-in account before the suite changes anything. Report only: a failure
# here is a warning, never a failed run. Skipped where flashlight isn't
# installed, e.g. running this script locally.
PERF_SCENARIOS=(cold-start search-typing)
if command -v flashlight >/dev/null; then
  for scenario in "${PERF_SCENARIOS[@]}"; do
    echo "::group::flashlight $scenario"
    REPORTS_DIR="$OUT/flashlight" bash perf/flashlight/run.sh "$scenario" 3 \
      || echo "::warning::Flashlight scenario $scenario failed; see the maestro-results artifact."
    echo "::endgroup::"
  done
else
  echo "::warning::flashlight not on PATH; skipping the perf pass."
fi

for flow in "${FLOWS[@]}"; do
  run_flow "$flow" || failed+=("$(basename "$flow")")
done

run_flow maestro/ci/teardown-account.yaml \
  || echo "::warning::Could not delete CI account $EMAIL; remove it in Supabase."

# After teardown, because it wipes the app's data, the account's key included.
run_flow maestro/login-errors.yaml || failed+=(login-errors.yaml)

{
  echo "## Maestro"
  echo "Ran $((${#FLOWS[@]} + 1)) flows, ${#failed[@]} failed."
  for f in "${failed[@]}"; do echo "- ❌ $f"; done
} >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"

if ((${#failed[@]})); then
  echo "::error::Failed flows: ${failed[*]}"
  exit 1
fi
