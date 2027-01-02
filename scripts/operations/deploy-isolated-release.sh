#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="${FANMIND_SOURCE_DIR:-/var/www/fanmind}"
RELEASE_ROOT="${FANMIND_RELEASE_ROOT:-/var/www/fanmind-releases}"
CURRENT_LINK="${FANMIND_CURRENT_RELEASE_LINK:-/var/www/fanmind-current}"
APP_NAME="${FANMIND_PM2_APP_NAME:-fanmind}"
BASE_URL="${FANMIND_DEPLOY_BASE_URL:-https://fanmind.ch}"
RETAIN_RELEASES="${FANMIND_RELEASE_RETENTION_COUNT:-4}"
RELEASE_COMMIT="${1:-}"
PM2_CONFIG_RELATIVE_PATH="ops/pm2/fanmind.production.config.cjs"
TEMP_RELEASE=""
OPERATIONS_CHECKOUT=""
SWITCHED=0
PREVIOUS_CWD=""
PREVIOUS_COMMIT=""
PREVIOUS_EXEC_MODE=""
PREVIOUS_LINK_TARGET=""
AVAILABILITY_LOG=""
AVAILABILITY_PID=""

monthly_boundary() {
  if [[ -n "${FANMIND_MONTHLY_CONTROL:-}" ]]; then
    node "$FANMIND_MONTHLY_CONTROL" checkpoint "${1:-boundary}"
  fi
}

# Only read/build/test npm children are cancellable. PM2 reload/rollback,
# privileged host updates and all SQL remain outside this timeout wrapper.
npm() {
  if [[ -n "${FANMIND_MONTHLY_CONTROL:-}" ]]; then
    monthly_boundary
    local remaining
    remaining="$(node "$FANMIND_MONTHLY_CONTROL" remaining)"
    (( remaining > 0 )) || return 124
    timeout --foreground --signal=TERM --kill-after=10s "$remaining" "$(type -P npm)" "$@"
  else
    command npm "$@"
  fi
}

log() {
  printf '[fanmind-release] %s\n' "$*"
}

fail() {
  printf '[fanmind-release] ERROR: %s\n' "$*" >&2
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "required command missing: $1"
}

stop_availability_probe() {
  if [[ -n "$AVAILABILITY_PID" ]]; then
    kill "$AVAILABILITY_PID" >/dev/null 2>&1 || true
    wait "$AVAILABILITY_PID" >/dev/null 2>&1 || true
    AVAILABILITY_PID=""
  fi
}

start_availability_probe() {
  AVAILABILITY_LOG="$(mktemp)"
  chmod 0600 "$AVAILABILITY_LOG"
  (
    while true; do
      status_code="000"
      if response_code="$(
        curl -sS -o /dev/null -w '%{http_code}' --max-time 2 \
          "$BASE_URL/api/version" 2>/dev/null
      )"; then
        if [[ "$response_code" =~ ^[0-9]{3}$ ]]; then
          status_code="$response_code"
        fi
      fi
      printf '%s\n' "$status_code" >> "$AVAILABILITY_LOG"
      sleep 0.25
    done
  ) &
  AVAILABILITY_PID=$!
}

verify_availability_probe() {
  [[ -r "$AVAILABILITY_LOG" ]] || return 1

  local sample_count
  local failed_count
  for _ in 1 2 3 4 5 6 7 8; do
    sample_count="$(wc -l < "$AVAILABILITY_LOG" | tr -d '[:space:]')"
    if [[ "$sample_count" =~ ^[0-9]+$ ]] && (( sample_count >= 2 )); then
      break
    fi
    sleep 0.25
  done
  stop_availability_probe
  sample_count="$(wc -l < "$AVAILABILITY_LOG" | tr -d '[:space:]')"
  failed_count="$(awk '$0 != "200" { failures += 1 } END { print failures + 0 }' "$AVAILABILITY_LOG")"
  log "release switch availability: samples=${sample_count:-0} non_200=${failed_count:-0}"

  [[ "$sample_count" =~ ^[0-9]+$ ]] \
    && (( sample_count >= 2 )) \
    && [[ "$failed_count" == "0" ]]
}

verify_built_deployment_id() {
  local release_dir="$1"
  local expected_commit="$2"
  FANMIND_REQUIRED_DEPLOYMENT_ID="$expected_commit" \
    node -e '
      const fs = require("node:fs");
      const path = process.argv[1];
      let payload;
      try {
        payload = JSON.parse(fs.readFileSync(path, "utf8"));
      } catch {
        process.exit(1);
      }
      process.exit(
        payload?.config?.deploymentId === process.env.FANMIND_REQUIRED_DEPLOYMENT_ID
          ? 0
          : 1,
      );
    ' "$release_dir/.next/required-server-files.json"
}

is_safe_release_path() {
  local candidate="$1"
  [[ -n "$candidate" ]] && [[ "$candidate" == "$RELEASE_ROOT"/* ]]
}

read_previous_pm2_cwd() {
  pm2 jlist | node -e '
    let body = "";
    process.stdin.on("data", chunk => body += chunk);
    process.stdin.on("end", () => {
      try {
        const list = JSON.parse(body);
        const processEntry = list.find(item => item?.name === process.env.FANMIND_PM2_APP_NAME);
        process.stdout.write(processEntry?.pm2_env?.pm_cwd || "");
      } catch {
        process.stdout.write("");
      }
    });
  '
}

read_previous_pm2_exec_mode() {
  pm2 jlist | node -e '
    let body = "";
    process.stdin.on("data", chunk => body += chunk);
    process.stdin.on("end", () => {
      try {
        const list = JSON.parse(body);
        const processEntry = list.find(item => item?.name === process.env.FANMIND_PM2_APP_NAME);
        process.stdout.write(processEntry?.pm2_env?.exec_mode || "");
      } catch {
        process.stdout.write("");
      }
    });
  '
}

read_live_commit() {
  curl -fsS --max-time 15 "$BASE_URL/api/version" 2>/dev/null |
    node -e '
      let body = "";
      process.stdin.on("data", chunk => body += chunk);
      process.stdin.on("end", () => {
        try {
          const payload = JSON.parse(body);
          process.stdout.write(/^[0-9a-f]{40}$/.test(payload.releaseCommit || "") ? payload.releaseCommit : "");
        } catch {
          process.stdout.write("");
        }
      });
    '
}

is_safe_runtime_target() {
  local candidate="$1"
  [[ "$candidate" == "$SOURCE_DIR" ]] || is_safe_release_path "$candidate"
}

switch_current_link() {
  local target="$1"
  is_safe_runtime_target "$target" || return 1
  sudo rm -f -- "${CURRENT_LINK}.new"
  sudo ln -s "$target" "${CURRENT_LINK}.new"
  sudo mv -Tf "${CURRENT_LINK}.new" "$CURRENT_LINK"
}

start_pm2_cluster() {
  local config_path="$1"
  local commit="$2"
  [[ -f "$config_path" ]] || return 1
  [[ -f "$CURRENT_LINK/package.json" ]] || return 1
  FANMIND_RELEASE_COMMIT="$commit" \
    FANMIND_CURRENT_RELEASE_LINK="$CURRENT_LINK" \
    FANMIND_PM2_APP_NAME="$APP_NAME" \
    pm2 start "$config_path" --only "$APP_NAME"
}

reload_pm2_cluster() {
  local config_path="$1"
  local commit="$2"
  [[ -f "$config_path" ]] || return 1
  [[ -f "$CURRENT_LINK/package.json" ]] || return 1
  FANMIND_RELEASE_COMMIT="$commit" \
    FANMIND_CURRENT_RELEASE_LINK="$CURRENT_LINK" \
    FANMIND_PM2_APP_NAME="$APP_NAME" \
    pm2 reload "$config_path" --only "$APP_NAME" --update-env
}

pm2_uses_rolling_release_contract() {
  local cwd
  local exec_mode
  cwd="$(read_previous_pm2_cwd || true)"
  exec_mode="$(read_previous_pm2_exec_mode || true)"
  [[ "$cwd" == "$CURRENT_LINK" ]] && [[ "$exec_mode" == "cluster_mode" ]]
}

verify_pm2_release_contract() {
  local expected_commit="$1"
  pm2 jlist | FANMIND_EXPECTED_PM2_CWD="$CURRENT_LINK" \
    FANMIND_EXPECTED_RELEASE_COMMIT="$expected_commit" \
    FANMIND_PM2_APP_NAME="$APP_NAME" \
    node -e '
      let body = "";
      process.stdin.on("data", chunk => body += chunk);
      process.stdin.on("end", () => {
        let list;
        try {
          list = JSON.parse(body);
        } catch {
          process.exit(1);
        }
        const matches = list.filter(item => item?.name === process.env.FANMIND_PM2_APP_NAME);
        const valid = matches.length === 1
          && matches[0]?.pm2_env?.status === "online"
          && matches[0]?.pm2_env?.exec_mode === "cluster_mode"
          && matches[0]?.pm2_env?.pm_cwd === process.env.FANMIND_EXPECTED_PM2_CWD
          && matches[0]?.pm2_env?.FANMIND_RELEASE_COMMIT === process.env.FANMIND_EXPECTED_RELEASE_COMMIT
          && matches[0]?.pm2_env?.FANMIND_RUNTIME_ENVIRONMENT === "production";
        process.exit(valid ? 0 : 1);
      });
    '
}

# Code without the Instagram workspace limit ignores
# FANMIND_INSTAGRAM_WORKSPACE_ID but obeys FANMIND_INSTAGRAM_ENABLED, which would
# open Instagram to every workspace. Files and markers are the same as in
# assertProductionInstagramLimit (scripts/operations/production-meta-runtime.mjs).
# Only called before the switch, never from rollback(). It prints nothing, so no
# setting value can reach the log. Exit 10: Instagram is on and the limit is
# missing. Any other non-zero exit: the check itself failed.
verify_instagram_limit() {
  local release_dir="$1"
  { pm2 jlist 2>/dev/null || true; } | node -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const [release, ...limit] = process.argv.slice(1);
    let body = "";
    process.stdin.on("data", chunk => body += chunk);
    process.stdin.on("end", () => {
      // Deliberately generous: any definition that reads as true counts, and so
      // does a reference to another variable, which is not resolved here.
      const on = raw => {
        let value = raw.trim();
        const end = /^[\x22\x27\x60]/.test(value) ? value.indexOf(value[0], 1) : -1;
        value = (end > 0 ? value.slice(1, end) : value.split("#")[0]).trim();
        return value === "true" || value.includes("$");
      };
      let enabled = false;
      for (const name of [".env", ".env.production", ".env.local", ".env.production.local"]) {
        let text;
        try {
          text = fs.readFileSync(path.join(release, name), "utf8");
        } catch (error) {
          if (error.code === "ENOENT") continue;
          process.exit(1);
        }
        const lines = text.matchAll(/^\s*(?:export\s+)?FANMIND_INSTAGRAM_ENABLED(?:[ \t]*=|:[ \t])(.*)$/gm);
        for (const line of lines) enabled = enabled || on(line[1]);
      }
      // A value the running process already carries wins over the files.
      try {
        enabled = enabled || JSON.parse(body).some(item =>
          item?.name === process.env.FANMIND_PM2_APP_NAME
            && String(item.pm2_env?.FANMIND_INSTAGRAM_ENABLED ?? "").trim() === "true");
      } catch {
        // No readable process list: the environment files decide.
      }
      if (!enabled) process.exit(0);
      for (let index = 0; index < limit.length; index += 2) {
        try {
          if (fs.readFileSync(path.join(release, limit[index]), "utf8").includes(limit[index + 1])) continue;
        } catch {
          // A missing file means a missing limit.
        }
        process.exit(10);
      }
      process.exit(0);
    });
  ' "$release_dir" \
    'src/lib/channelAvailability.mjs' 'export function isInstagramWorkspaceAllowed(' \
    'src/app/channels/instagramWebhookActions.ts' 'isMetaChannelEnabledForWorkspace(process.env, "instagram", '
}

# The same for Facebook and WhatsApp: FANMIND_<name>_ENABLED requires one valid
# FANMIND_<name>_WORKSPACE_ID ("all" is none) and a release that enforces it.
# Facebook markers as in assertProductionFacebookLimit.
# Only called before the switch and prints nothing. Exit 10: the limit is missing
# in the release. Exit 11: on without one valid workspace ID.
verify_one_workspace_limit() {
  local release_dir="$1" channel="$2"
  shift 2
  { pm2 jlist 2>/dev/null || true; } | node -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const [release, channel, ...limit] = process.argv.slice(1);
    const ENABLED = `FANMIND_${channel}_ENABLED`, WORKSPACE = `FANMIND_${channel}_WORKSPACE_ID`;
    let body = "";
    process.stdin.on("data", chunk => body += chunk);
    process.stdin.on("end", () => {
      const read = raw => {
        const value = raw.trim();
        const end = /^[\x22\x27\x60]/.test(value) ? value.indexOf(value[0], 1) : -1;
        return (end > 0 ? value.slice(1, end) : value.split("#")[0]).trim();
      };
      const switches = [], workspaces = [];
      for (const name of [".env", ".env.production", ".env.local", ".env.production.local"]) {
        let text;
        try {
          text = fs.readFileSync(path.join(release, name), "utf8");
        } catch (error) {
          if (error.code === "ENOENT") continue;
          process.exit(1);
        }
        const lines = text.matchAll(new RegExp(`^\\s*(?:export\\s+)?(${ENABLED}|${WORKSPACE})(?:[ \\t]*=|:[ \\t])(.*)$`, "gm"));
        for (const line of lines) (line[1] === ENABLED ? switches : workspaces).push(read(line[2]));
      }
      // A value the running process already carries wins over the files.
      try {
        for (const item of JSON.parse(body)) {
          if (item?.name !== process.env.FANMIND_PM2_APP_NAME) continue;
          const on = item.pm2_env?.[ENABLED], only = item.pm2_env?.[WORKSPACE];
          if (on !== undefined) switches.push(String(on).trim());
          if (only !== undefined) workspaces.push(String(only).trim());
        }
      } catch {
        // No readable process list: the environment files decide.
      }
      // A reference to another variable is not resolved and counts as on.
      if (!switches.some(value => value === "true" || value.includes("$"))) process.exit(0);
      const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!workspaces.length || !workspaces.every(value =>
        id.test(value) && value.toLowerCase() === workspaces[0].toLowerCase())) process.exit(11);
      for (let index = 0; index < limit.length; index += 2) {
        try {
          if (fs.readFileSync(path.join(release, limit[index]), "utf8").includes(limit[index + 1])) continue;
        } catch {
          // A missing file means a missing limit.
        }
        process.exit(10);
      }
      process.exit(0);
    });
  ' "$release_dir" "$channel" "$@"
}

rollback() {
  local reason="$1"
  SWITCHED=0
  log "rollback requested: $reason"

  local rollback_commit="$PREVIOUS_COMMIT"
  if [[ ! "$rollback_commit" =~ ^[0-9a-f]{40}$ ]]; then
    rollback_commit="unknown"
  fi

  local rollback_target="$PREVIOUS_LINK_TARGET"
  local link_restored=0
  if ! is_safe_runtime_target "$rollback_target" && is_safe_runtime_target "$PREVIOUS_CWD"; then
    rollback_target="$PREVIOUS_CWD"
  fi
  if is_safe_runtime_target "$rollback_target" && switch_current_link "$rollback_target"; then
    link_restored=1
  else
    log "previous release link could not be restored"
  fi

  if [[ "$PREVIOUS_EXEC_MODE" == "cluster_mode" ]] \
    && [[ "$PREVIOUS_CWD" == "$CURRENT_LINK" ]] \
    && [[ "$link_restored" -eq 1 ]]; then
    if reload_pm2_cluster "$RELEASE_DIR/$PM2_CONFIG_RELATIVE_PATH" "$rollback_commit"; then
      pm2 save
      log "rolling rollback completed to previous release"
      return 0
    fi
    log "rolling rollback failed; trying legacy fallback"
  fi

  pm2 delete "$APP_NAME" >/dev/null 2>&1 || true

  if [[ -n "$PREVIOUS_CWD" ]] && [[ -f "$PREVIOUS_CWD/package.json" ]]; then
    if FANMIND_RELEASE_COMMIT="$rollback_commit" \
      FANMIND_RUNTIME_ENVIRONMENT=production \
      NODE_ENV=production \
      pm2 start npm --name "$APP_NAME" --cwd "$PREVIOUS_CWD" -- start; then
      pm2 save
      log "legacy rollback completed to previous cwd"
      return 0
    fi
    log "previous cwd could not be started; trying source checkout fallback"
  fi

  if [[ -f "$SOURCE_DIR/package.json" ]] && [[ -d "$SOURCE_DIR/.next" ]]; then
    if FANMIND_RELEASE_COMMIT="$rollback_commit" \
      FANMIND_RUNTIME_ENVIRONMENT=production \
      NODE_ENV=production \
      pm2 start npm --name "$APP_NAME" --cwd "$SOURCE_DIR" -- start; then
      pm2 save
      log "legacy rollback completed to source checkout fallback"
      return 0
    fi
    log "source checkout fallback could not be started"
  fi

  log "rollback target unavailable; manual intervention required"
  return 1
}

cleanup() {
  stop_availability_probe
  if [[ -n "$OPERATIONS_CHECKOUT" ]] && [[ -d "$OPERATIONS_CHECKOUT" ]]; then
    rm -rf -- "$OPERATIONS_CHECKOUT"
  fi
  if [[ -n "$AVAILABILITY_LOG" ]] && [[ -f "$AVAILABILITY_LOG" ]]; then
    rm -f -- "$AVAILABILITY_LOG"
  fi
  if [[ -n "$TEMP_RELEASE" ]] && [[ -d "$TEMP_RELEASE" ]]; then
    rm -rf -- "$TEMP_RELEASE"
  fi
}

on_exit() {
  local status=$?
  trap - EXIT
  cleanup
  if [[ "$status" -ne 0 ]] && [[ "$SWITCHED" -eq 1 ]]; then
    rollback "unexpected failure after PM2 switched to the new release" || true
  fi
  exit "$status"
}
trap on_exit EXIT

[[ "$RELEASE_COMMIT" =~ ^[0-9a-f]{40}$ ]] || fail "release commit must be a full SHA"
[[ "$RETAIN_RELEASES" =~ ^[1-9][0-9]*$ ]] || fail "retention count must be a positive integer"
[[ -d "$SOURCE_DIR/.git" ]] || fail "source checkout not found"
[[ -r "$SOURCE_DIR/.env.production" ]] || fail "source production environment file not readable"

for command in git tar npm node pm2 curl sudo readlink mktemp awk wc tr sleep; do
  require_command "$command"
done

export FANMIND_PM2_APP_NAME="$APP_NAME"
PREVIOUS_CWD="$(read_previous_pm2_cwd || true)"
PREVIOUS_COMMIT="$(read_live_commit || true)"
PREVIOUS_EXEC_MODE="$(read_previous_pm2_exec_mode || true)"
PREVIOUS_LINK_TARGET="$(readlink -f "$CURRENT_LINK" 2>/dev/null || true)"

monthly_boundary
log "building isolated release $RELEASE_COMMIT"
log "previous cwd: ${PREVIOUS_CWD:-unknown}"
log "previous commit: ${PREVIOUS_COMMIT:-unknown}"
log "previous PM2 mode: ${PREVIOUS_EXEC_MODE:-unknown}"

cd "$SOURCE_DIR"
git fetch --prune origin main
if ! git cat-file -e "$RELEASE_COMMIT^{commit}" 2>/dev/null; then
  git fetch --no-tags origin "$RELEASE_COMMIT"
fi
git merge-base --is-ancestor "$RELEASE_COMMIT" origin/main \
  || fail "release commit is not reachable from origin/main"

sudo install -d -o "$(id -u)" -g "$(id -g)" -m 0755 "$RELEASE_ROOT"
RELEASE_DIR="$RELEASE_ROOT/$RELEASE_COMMIT"
TEMP_RELEASE="$RELEASE_ROOT/.${RELEASE_COMMIT}.tmp.$$"

if [[ -e "$RELEASE_DIR" ]]; then
  if [[ "$PREVIOUS_CWD" == "$RELEASE_DIR" ]] || [[ "$PREVIOUS_LINK_TARGET" == "$RELEASE_DIR" ]]; then
    log "release is already active; validating without rebuilding"
  else
    is_safe_release_path "$RELEASE_DIR" || fail "unsafe existing release path"
    rm -rf -- "$RELEASE_DIR"
  fi
fi

if [[ ! -d "$RELEASE_DIR" ]]; then
  mkdir -m 0755 "$TEMP_RELEASE"
  git archive --format=tar "$RELEASE_COMMIT" | tar -xf - -C "$TEMP_RELEASE"
  ln -s "$SOURCE_DIR/.env.production" "$TEMP_RELEASE/.env.production"

  cd "$TEMP_RELEASE"
  SUPPORT_HELP_BUILD_REQUEST="${FANMIND_SUPPORT_HELP_BUILD_ENABLE:-false}"
  case "$SUPPORT_HELP_BUILD_REQUEST" in true|false) ;; *) fail "Invalid Support help build request" ;; esac
  if [[ "$SUPPORT_HELP_BUILD_REQUEST" == true ]]; then
    [[ "${FANMIND_REQUIRE_SUPPORT_DISABLED:-false}" != true ]] \
      || fail "Support help UI conflicts with required disabled Support"
    node -e '
      const { readSupportSetting } = require("./ops/pm2/support-runtime-setting.cjs");
      process.exit(readSupportSetting(process.cwd()) === "true" ? 0 : 1);
    ' || fail "Support help UI requires already enabled Support"
  fi
  npm ci --no-audit --no-fund
  npm run verify:truth
  npm run lint
  # Operations verifies committed source. Keep Git out of the runtime archive
  # and never test in SOURCE_DIR, which may still be the live rollback target.
  OPERATIONS_CHECKOUT="$(mktemp -d "$RELEASE_ROOT/.${RELEASE_COMMIT}.tests.XXXXXXXX")"
  git clone --shared --no-checkout --quiet "$SOURCE_DIR" "$OPERATIONS_CHECKOUT"
  git -C "$OPERATIONS_CHECKOUT" checkout --quiet --detach "$RELEASE_COMMIT"
  [[ "$(git -C "$OPERATIONS_CHECKOUT" rev-parse HEAD)" == "$RELEASE_COMMIT" ]] \
    || fail "Operations checkout does not match the reviewed release"
  (
    cd "$OPERATIONS_CHECKOUT"
    npm ci --no-audit --no-fund
    npm run test:operations
  )
  rm -rf -- "$OPERATIONS_CHECKOUT"
  OPERATIONS_CHECKOUT=""
  npm run test:release-integrations
  if [[ "$SUPPORT_HELP_BUILD_REQUEST" == true ]]; then
    NEXT_PUBLIC_FANMIND_INAPP_HELP_ENABLED=true NEXT_DEPLOYMENT_ID="$RELEASE_COMMIT" npm run build
  else
    NEXT_DEPLOYMENT_ID="$RELEASE_COMMIT" npm run build
  fi
  [[ -f ".next/required-server-files.json" ]] || fail "required Next.js build metadata missing"
  [[ -f "$PM2_CONFIG_RELATIVE_PATH" ]] || fail "PM2 production configuration missing"

  mv "$TEMP_RELEASE" "$RELEASE_DIR"
  TEMP_RELEASE=""
fi

monthly_boundary switch
verify_built_deployment_id "$RELEASE_DIR" "$RELEASE_COMMIT" \
  || fail "Next.js deployment ID is not bound to the release commit"

if [[ "${FANMIND_REQUIRE_SUPPORT_DISABLED:-false}" == "true" ]]; then
  node -e '
    const { readSupportSetting } = require(process.argv[1]);
    process.exit(readSupportSetting(process.argv[2]) === "false" ? 0 : 1);
  ' "$RELEASE_DIR/ops/pm2/support-runtime-setting.cjs" "$RELEASE_DIR" \
    || fail "Support must remain disabled for this deployment"
fi

# ChatAdmin is a separate application. Reject an accidentally re-coupled
# release before switching the live symlink or process; never probe its provider.
for retired_path in src/app/chatadmin src/app/api/chatadmin scripts/operations/chat-admin-model-preflight.mjs; do
  if [[ -e "$RELEASE_DIR/$retired_path" || -L "$RELEASE_DIR/$retired_path" ]]; then
    fail "ChatAdmin source must not be present in a FanMind release: $retired_path"
  fi
done

sudo nginx -t

INSTAGRAM_LIMIT_STATUS=0
verify_instagram_limit "$RELEASE_DIR" || INSTAGRAM_LIMIT_STATUS=$?
case "$INSTAGRAM_LIMIT_STATUS" in
  0) ;;
  10) fail "INSTAGRAM_LIMIT_GATE=instagram_limit_missing_in_release" ;;
  *) fail "INSTAGRAM_LIMIT_GATE=instagram_limit_check_failed" ;;
esac

FACEBOOK_LIMIT_STATUS=0
verify_one_workspace_limit "$RELEASE_DIR" FACEBOOK \
  'src/lib/channelAvailability.mjs' 'export function isFacebookWorkspaceAllowed(' \
  'src/lib/metaWebhook.ts' 'isFacebookDataAccessAllowed(process.env, ' \
  'src/app/channels/facebookWebhookActions.ts' 'isFacebookDataAccessAllowed(process.env, ' \
  || FACEBOOK_LIMIT_STATUS=$?
case "$FACEBOOK_LIMIT_STATUS" in
  0) ;;
  10) fail "FACEBOOK_LIMIT_GATE=facebook_limit_missing_in_release" ;;
  11) fail "FACEBOOK_LIMIT_GATE=facebook_workspace_missing" ;;
  *) fail "FACEBOOK_LIMIT_GATE=facebook_limit_check_failed" ;;
esac

WHATSAPP_LIMIT_STATUS=0
verify_one_workspace_limit "$RELEASE_DIR" WHATSAPP \
  'src/lib/whatsappCloudSendPolicy.mjs' 'isOnlyWorkspace(environment.FANMIND_WHATSAPP_WORKSPACE_ID' \
  'src/lib/whatsappCloudInboundPolicy.mjs' 'isOnlyWorkspace(environment.FANMIND_WHATSAPP_WORKSPACE_ID' \
  || WHATSAPP_LIMIT_STATUS=$?
case "$WHATSAPP_LIMIT_STATUS" in
  0) ;;
  10) fail "WHATSAPP_LIMIT_GATE=whatsapp_limit_missing_in_release" ;;
  11) fail "WHATSAPP_LIMIT_GATE=whatsapp_workspace_missing" ;;
  *) fail "WHATSAPP_LIMIT_GATE=whatsapp_limit_check_failed" ;;
esac

start_availability_probe

if ! switch_current_link "$RELEASE_DIR"; then
  fail "current release link could not be switched"
fi
SWITCHED=1

if pm2_uses_rolling_release_contract; then
  log "switching release with PM2 rolling reload"
  if ! reload_pm2_cluster "$RELEASE_DIR/$PM2_CONFIG_RELATIVE_PATH" "$RELEASE_COMMIT"; then
    rollback "PM2 rolling reload failed" || true
    fail "new release could not be reloaded"
  fi
else
  log "migrating legacy PM2 process to the rolling release contract"
  pm2 delete "$APP_NAME" >/dev/null 2>&1 || true
  if ! start_pm2_cluster "$RELEASE_DIR/$PM2_CONFIG_RELATIVE_PATH" "$RELEASE_COMMIT"; then
    rollback "PM2 cluster migration failed" || true
    fail "new release could not be started in cluster mode"
  fi
fi

if ! verify_pm2_release_contract "$RELEASE_COMMIT"; then
  rollback "PM2 release contract verification failed" || true
  fail "new release does not satisfy the PM2 rolling release contract"
fi

if [[ "${FANMIND_REQUIRE_SUPPORT_DISABLED:-false}" == "true" ]]; then
  if ! pm2 jlist | node -e '
    let body = "";
    process.stdin.on("data", chunk => body += chunk);
    process.stdin.on("end", () => {
      try {
        const list = JSON.parse(body).filter(item => item?.name === process.env.FANMIND_PM2_APP_NAME);
        process.exit(list.length === 1 && list[0].pm2_env?.FANMIND_SUPPORT_CENTRE_ENABLED === "false" ? 0 : 1);
      } catch { process.exit(1); }
    });
  '; then
    rollback "Support disabled-state verification failed" || true
    fail "Support was not confirmed disabled after deployment"
  fi
  log "SUPPORT_DEPLOY_DISABLED=PASS"
fi

HEALTH_OK=0
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsSL --max-time 15 "$BASE_URL/login" -o /dev/null; then
    HEALTH_OK=1
    break
  fi
  log "application not ready; attempt $attempt/10"
  sleep 3
done

if [[ "$HEALTH_OK" -ne 1 ]]; then
  rollback "login healthcheck failed" || true
  fail "new release failed login healthcheck"
fi

cd "$RELEASE_DIR"
if ! FANMIND_SMOKE_BASE_URL="$BASE_URL" \
  FANMIND_EXPECTED_RELEASE_COMMIT="$RELEASE_COMMIT" \
  FANMIND_EXPECTED_RUNTIME_ENVIRONMENT=production \
  npm run smoke:public; then
  rollback "public smoke test failed" || true
  fail "new release failed public smoke test"
fi

if ! verify_availability_probe; then
  rollback "release switch availability probe detected an outage" || true
  fail "new release caused a public availability gap"
fi

cd "$SOURCE_DIR"
monthly_boundary
if ! git reset --hard "$RELEASE_COMMIT"; then
  rollback "source checkout synchronization failed" || true
  fail "source checkout could not be synchronized"
fi

pm2 save
SWITCHED=0
monthly_boundary

mapfile -t RELEASE_PATHS < <(
  find "$RELEASE_ROOT" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' |
    sort -nr |
    awk '{ $1=""; sub(/^ /, ""); print }'
)

kept=0
for candidate in "${RELEASE_PATHS[@]}"; do
  if [[ "$candidate" == "$RELEASE_DIR" ]] \
    || [[ "$candidate" == "$PREVIOUS_CWD" ]] \
    || [[ "$candidate" == "$PREVIOUS_LINK_TARGET" ]]; then
    kept=$((kept + 1))
    continue
  fi
  if (( kept < RETAIN_RELEASES )); then
    kept=$((kept + 1))
    continue
  fi
  is_safe_release_path "$candidate" || fail "unsafe release cleanup path"
  rm -rf -- "$candidate"
  log "removed old release $(basename "$candidate")"
done

log "isolated release deployment completed at $RELEASE_COMMIT"

