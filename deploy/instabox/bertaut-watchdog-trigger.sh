#!/usr/bin/env bash
# Pemicu watchdog dari dalam mesin.
#
# Cron GitHub terbukti tidak selalu mengirim scheduled run. Timer ini berjalan
# selagi mesin masih hidup, lalu memicu workflow watchdog SEBELUM maxRun habis.
# Workflow yang menjalankan suspend+resume dari luar, jadi mesin tidak perlu
# membangunkan dirinya sendiri.
set -euo pipefail

KEEPALIVE_ENV="${KEEPALIVE_ENV:-/root/instabox-keepalive/.env}"
MACHINE_OVERRIDE="${INSTABOX_MACHINE:-}"

if [ -z "${INSTABOX_API_KEY:-}" ]; then
  # shellcheck disable=SC1090
  set -a
  . "$KEEPALIVE_ENV"
  set +a
fi

# File keepalive memakai INSTABOX_MACHINE untuk nama/ID internal. Nilai dari
# /etc/bertaut-watchdog.env (ID m_...) harus menang.
if [ -n "$MACHINE_OVERRIDE" ]; then
  INSTABOX_MACHINE="$MACHINE_OVERRIDE"
fi

API="${INSTABOX_API:-https://api.instabox.sh}"
KEY="${INSTABOX_API_KEY:?INSTABOX_API_KEY belum diisi}"
MACHINE="${INSTABOX_MACHINE:?INSTABOX_MACHINE belum diisi}"
REPO="${WATCHDOG_REPO:?WATCHDOG_REPO belum diisi}"
WORKFLOW="${WATCHDOG_WORKFLOW:-instabox-watchdog.yml}"
REF="${WATCHDOG_REF:-master}"
ROTATE_BEFORE_MIN="${ROTATE_BEFORE_MIN:-25}"
RETRY_SECONDS="${RETRY_SECONDS:-600}"
STATE_FILE="${STATE_FILE:-/run/bertaut-watchdog-trigger.last}"
DRY_RUN="${DRY_RUN:-0}"
TOKEN="${GITHUB_TOKEN:-}"

log() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }

get_machine() {
  curl -sS -m 30 -H "X-API-Key: $KEY" "$API/v1/machines/$MACHINE"
}

field() {
  python3 -c 'import json,sys;print(json.load(sys.stdin).get(sys.argv[1],""))' "$1"
}

dispatch() {
  local force="$1"
  local code

  if [ -z "$TOKEN" ]; then
    log "GITHUB_TOKEN kosong; dispatch dilewati"
    return 1
  fi

  if [ "$DRY_RUN" = "1" ]; then
    log "dry-run: dispatch force_cycle=$force"
    return 0
  fi

  code="$(
    {
      printf 'Authorization: Bearer %s\n' "$TOKEN"
      printf 'Accept: application/vnd.github+json\n'
      printf 'X-GitHub-Api-Version: 2022-11-28\n'
    } | curl -sS -m 30 -o /dev/null -w '%{http_code}' -X POST \
      "https://api.github.com/repos/$REPO/actions/workflows/$WORKFLOW/dispatches" \
      -H @- \
      -d "{\"ref\":\"$REF\",\"inputs\":{\"force_cycle\":\"$force\"}}"
  )"

  log "dispatch force_cycle=$force http=$code"

  case "$code" in
    204)
      date +%s > "$STATE_FILE"
      return 0
      ;;
    *)
      return 1
      ;;
  esac
}

body="$(get_machine)"
state="$(printf '%s' "$body" | field state)"
maxrun="$(printf '%s' "$body" | field maxRunMinutes)"
started="$(printf '%s' "$body" | field runStartedAt)"
log "state=$state maxRun=${maxrun:-?} started=${started:-?}"

if [ "$state" != "running" ]; then
  # Timer ini normalnya hanya jalan saat mesin hidup. Kalau ada race dan mesin
  # sudah suspended, dispatch non-force supaya workflow mencoba resume.
  log "mesin tidak running; minta watchdog resume"
  if [ -f "$STATE_FILE" ] && [ $(( $(date +%s) - $(cat "$STATE_FILE") )) -lt "$RETRY_SECONDS" ]; then
    log "throttled"
    exit 0
  fi
  dispatch false || exit 1
  exit 0
fi

remain=""
case "$maxrun" in
  ''|*[!0-9]*) ;;
  *)
    if [ "$maxrun" -gt 0 ] && [ -n "$started" ]; then
      remain=$(( ( $(date -d "$started" +%s) + maxrun * 60 - $(date +%s) ) / 60 ))
    fi
    ;;
esac

log "sisa maxRun=${remain:-?} menit"

if [ -z "$remain" ] || [ "$remain" -gt "$ROTATE_BEFORE_MIN" ]; then
  exit 0
fi

if [ -f "$STATE_FILE" ] && [ $(( $(date +%s) - $(cat "$STATE_FILE") )) -lt "$RETRY_SECONDS" ]; then
  log "throttled"
  exit 0
fi

log "memicu rotasi sebelum maxRun habis"
dispatch true
