#!/usr/bin/env bash
set -euo pipefail

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
BRANCH="${BRANCH:-master}"
REMOTE="${REMOTE:-origin}"
SERVICE_NAME="${SERVICE_NAME:-bertaut-bot.service}"
STATE_DIR="${STATE_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/bertaut-bot}"
SETUP_SCRIPT="${SETUP_SCRIPT:-$APP_DIR/setup.sh}"
SYSTEMCTL="${SYSTEMCTL:-systemctl}"
HEALTH_WAIT_SECONDS="${HEALTH_WAIT_SECONDS:-5}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-1800}"
REMOTE_TIMEOUT_SECONDS="${REMOTE_TIMEOUT_SECONDS:-60}"
MAX_FAILURES="${MAX_FAILURES:-5}"

LOCK_FILE="$STATE_DIR/update.lock"
PAUSE_FILE="$STATE_DIR/autoupdate.disabled"
LAST_SUCCESS_FILE="$STATE_DIR/last-success"
LAST_ATTEMPT_FILE="$STATE_DIR/last-attempt"
FAIL_COUNT_FILE="$STATE_DIR/fail-count"
NEXT_ATTEMPT_FILE="$STATE_DIR/next-attempt"

log() { printf '[autoupdate] %s\n' "$*"; }
warn() { printf '[autoupdate] WARN: %s\n' "$*" >&2; }

mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR" 2>/dev/null || true

if [ -e "$PAUSE_FILE" ]; then
  log "paused by $PAUSE_FILE"
  exit 0
fi

if [ -f "$NEXT_ATTEMPT_FILE" ]; then
  now="$(date +%s)"
  next="$(cat "$NEXT_ATTEMPT_FILE" 2>/dev/null || echo 0)"
  if [ "$now" -lt "$next" ]; then
    log "backoff until $(date -d "@$next" '+%Y-%m-%d %H:%M:%S' 2>/dev/null || echo "$next")"
    exit 0
  fi
fi

if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    log "another update is running"
    exit 0
  fi
else
  LOCK_DIR="$STATE_DIR/update.lock.d"
  if ! mkdir "$LOCK_DIR" 2>/dev/null; then
    log "another update is running"
    exit 0
  fi
  trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT
fi

cd "$APP_DIR" || {
  warn "app dir not found: $APP_DIR"
  exit 1
}

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  warn "not a git repository: $APP_DIR"
  exit 1
fi

current_branch="$(git symbolic-ref --quiet --short HEAD || true)"
if [ "$current_branch" != "$BRANCH" ]; then
  log "skip: branch '${current_branch:-detached}' != '$BRANCH'"
  exit 0
fi

if [ -n "$(git status --porcelain)" ]; then
  log "skip: working tree has local changes"
  exit 0
fi

local_sha="$(git rev-parse HEAD)"
last_success="$(cat "$LAST_SUCCESS_FILE" 2>/dev/null || true)"

run_with_timeout() {
  local seconds="$1"
  shift
  if command -v timeout >/dev/null 2>&1; then
    timeout --kill-after=30 "$seconds" "$@"
  else
    "$@"
  fi
}

if ! remote_sha="$(run_with_timeout "$REMOTE_TIMEOUT_SECONDS" git ls-remote "$REMOTE" "refs/heads/$BRANCH" | awk 'NR==1{print $1}')"; then
  warn "remote check failed"
  exit 0
fi
if [ -z "$remote_sha" ]; then
  warn "remote branch not found: $REMOTE/$BRANCH"
  exit 0
fi

is_active() { "$SYSTEMCTL" --user is-active --quiet "$SERVICE_NAME"; }

if [ -z "$last_success" ]; then
  if [ "$remote_sha" = "$local_sha" ] && is_active; then
    printf '%s\n' "$local_sha" > "$LAST_SUCCESS_FILE"
    log "bootstrap: last-success=$local_sha"
    exit 0
  fi
  log "bootstrap: no state, deploying $remote_sha"
fi

if [ "$remote_sha" = "$last_success" ]; then
  if is_active; then
    log "up to date at $remote_sha"
    exit 0
  fi
  warn "service inactive at last-success; repairing with setup.sh"
fi

if [ "$remote_sha" != "$local_sha" ] && [ "$remote_sha" != "$last_success" ]; then
  if ! run_with_timeout "$REMOTE_TIMEOUT_SECONDS" git fetch --quiet "$REMOTE" "$BRANCH"; then
    warn "git fetch failed"
    exit 0
  fi
  remote_sha="$(git rev-parse FETCH_HEAD)"
fi

if ! git merge-base --is-ancestor "$local_sha" "$remote_sha"; then
  warn "skip: local HEAD is not an ancestor of $REMOTE/$BRANCH (diverged or ahead)"
  exit 0
fi

if [ ! -f "$SETUP_SCRIPT" ]; then
  warn "setup script not found: $SETUP_SCRIPT"
  exit 1
fi

log "deploying $local_sha -> $remote_sha"
printf '%s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" > "$LAST_ATTEMPT_FILE"

setup_ok=0
if run_with_timeout "$TIMEOUT_SECONDS" bash "$SETUP_SCRIPT"; then
  setup_ok=1
fi

if [ "$HEALTH_WAIT_SECONDS" -gt 0 ]; then
  sleep "$HEALTH_WAIT_SECONDS"
fi

if [ "$setup_ok" -eq 1 ] && is_active; then
  deployed_sha="$(git rev-parse HEAD)"
  printf '%s\n' "$deployed_sha" > "$LAST_SUCCESS_FILE"
  rm -f "$FAIL_COUNT_FILE" "$NEXT_ATTEMPT_FILE"
  log "success: $deployed_sha"
  exit 0
fi

fail_count=0
if [ -f "$FAIL_COUNT_FILE" ]; then
  fail_count="$(cat "$FAIL_COUNT_FILE" 2>/dev/null || echo 0)"
fi
case "$fail_count" in
  '' | *[!0-9]*) fail_count=0 ;;
esac
fail_count=$((fail_count + 1))
printf '%s\n' "$fail_count" > "$FAIL_COUNT_FILE"

backoff=$((60 * (1 << (fail_count - 1))))
if [ "$backoff" -gt 1800 ]; then
  backoff=1800
fi
next_attempt=$(($(date +%s) + backoff))
printf '%s\n' "$next_attempt" > "$NEXT_ATTEMPT_FILE"

warn "deploy failed (attempt $fail_count/$MAX_FAILURES), next attempt in ${backoff}s"

current_sha="$(git rev-parse HEAD)"
if [ -n "$last_success" ] && [ "$current_sha" != "$last_success" ] && ! is_active; then
  warn "service inactive; rolling back to $last_success"
  if run_with_timeout "$TIMEOUT_SECONDS" bash "$SETUP_SCRIPT" --ref "$last_success"; then
    if is_active; then
      warn "rollback restored service at $last_success"
    else
      warn "rollback ran but service is still inactive"
    fi
  else
    warn "rollback failed"
  fi
  printf '%s\n' "paused after failed deploy at $(date -u '+%Y-%m-%dT%H:%M:%SZ')" > "$PAUSE_FILE"
fi

if [ "$fail_count" -ge "$MAX_FAILURES" ]; then
  printf '%s\n' "paused after $fail_count failures at $(date -u '+%Y-%m-%dT%H:%M:%SZ')" > "$PAUSE_FILE"
  warn "paused after $fail_count failures; remove $PAUSE_FILE to resume"
fi

exit 1
