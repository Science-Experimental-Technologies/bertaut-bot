#!/usr/bin/env bash
# Instabox watchdog: hidupkan mesin yang suspended, dan rotasi sebelum maxRun habis.
#
# Dijalankan dari luar mesin (GitHub Actions), karena proses di dalam mesin
# ikut membeku saat mesin di-suspend dan tidak bisa membangunkan dirinya sendiri.
set -euo pipefail

API="${INSTABOX_API:-https://api.instabox.sh}"
KEY="${INSTABOX_API_KEY:?INSTABOX_API_KEY belum diisi}"
MACHINE="${MACHINE_ID:?MACHINE_ID belum diisi}"
ROTATE_BEFORE_MIN="${ROTATE_BEFORE_MIN:-15}"
FORCE_CYCLE="${FORCE_CYCLE:-0}"
DRY_RUN="${DRY_RUN:-0}"

log() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }

get_machine() {
  curl -sS -m 30 -H "X-API-Key: $KEY" "$API/v1/machines/$MACHINE"
}

field() {
  python3 -c 'import json,sys;print(json.load(sys.stdin).get(sys.argv[1],""))' "$1"
}

post() {
  curl -sS -m 30 -o /dev/null -w '%{http_code}' -X POST "$API/v1/machines/$MACHINE/$1" \
    -H "X-API-Key: $KEY" \
    -H "Idempotency-Key: wd-$1-${GITHUB_RUN_ID:-local}-$RANDOM"
}

wait_running() {
  local i s
  for i in $(seq 1 18); do
    sleep 5
    s="$(get_machine | field state)"
    [ "$s" = "running" ] && return 0
  done
  return 1
}

body="$(get_machine)"
state="$(printf '%s' "$body" | field state)"
maxrun="$(printf '%s' "$body" | field maxRunMinutes)"
started="$(printf '%s' "$body" | field runStartedAt)"
cooldown="$(printf '%s' "$body" | field cooldownUntil)"
log "state=$state maxRun=${maxrun:-?} started=${started:-?} cooldown=${cooldown:-none}"

if [ "$state" != "running" ]; then
  log "mesin tidak running -> resume"
  if [ "$DRY_RUN" = "1" ]; then log "dry-run: berhenti"; exit 0; fi
  code="$(post resume)"
  log "resume=$code"
  case "$code" in
    200|202) ;;
    *) log "resume ditolak -> start=$(post start)" ;;
  esac
  if wait_running; then log "mesin running lagi"; exit 0; fi
  log "masih belum running, coba lagi di putaran berikutnya"
  exit 1
fi

remain=""
case "$maxrun" in
  ''|*[!0-9]*) ;;
  *) [ "$maxrun" -gt 0 ] && [ -n "$started" ] && remain=$(( ( $(date -d "$started" +%s) + maxrun * 60 - $(date +%s) ) / 60 )) ;;
esac
log "sisa maxRun=${remain:-?} menit"

if [ "$FORCE_CYCLE" = "1" ] || { [ -n "$remain" ] && [ "$remain" -le "$ROTATE_BEFORE_MIN" ]; }; then
  log "rotasi: suspend"
  if [ "$DRY_RUN" = "1" ]; then log "dry-run: berhenti"; exit 0; fi
  code="$(post suspend)"
  log "suspend=$code"
  for _ in $(seq 1 15); do
    sleep 4
    [ "$(get_machine | field state)" = "suspended" ] && break
  done
  sleep 15
  code="$(post resume)"
  log "resume=$code"
  case "$code" in
    200|202) ;;
    *) log "resume ditolak -> start=$(post start)" ;;
  esac
  if wait_running; then log "rotasi selesai, mesin running"; exit 0; fi
  log "rotasi gagal, coba lagi di putaran berikutnya"
  exit 1
fi

log "sehat, tidak ada aksi"
