#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/deploy/instabox/fetchs.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fail() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }
ok() { printf 'ok - %s\n' "$*"; }
assert_eq() { [ "$1" = "$2" ] || fail "$3 (expected '$2', got '$1')"; }
assert_file() { [ -f "$1" ] || fail "missing file: $1"; }

git init --bare -q "$TMP/remote.git"
git clone -q "$TMP/remote.git" "$TMP/seed"
git -C "$TMP/seed" config user.email test@example.com
git -C "$TMP/seed" config user.name test
printf 'one\n' > "$TMP/seed/file.txt"
git -C "$TMP/seed" add file.txt
git -C "$TMP/seed" commit -qm one
git -C "$TMP/seed" push -q origin master

git clone -q "$TMP/remote.git" "$TMP/app"
git -C "$TMP/app" config user.email test@example.com
git -C "$TMP/app" config user.name test

cat > "$TMP/systemctl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *is-active*) exit "${FAKE_ACTIVE:-0}" ;;
  *is-enabled*) exit "${FAKE_ENABLED:-0}" ;;
esac
exit 0
EOF
chmod +x "$TMP/systemctl"

cat > "$TMP/setup.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$SETUP_LOG"
if [ "${1:-}" = "--ref" ]; then
  git -C "$APP_DIR" checkout -q --detach "$2"
  exit 0
fi
if [ "${FAKE_SETUP_FAIL:-0}" = "1" ]; then
  git -C "$APP_DIR" pull -q --ff-only origin master || true
  exit 1
fi
git -C "$APP_DIR" pull -q --ff-only origin master
EOF
chmod +x "$TMP/setup.sh"

run_fetchs() {
  env \
    APP_DIR="$TMP/app" \
    STATE_DIR="$TMP/state" \
    SERVICE_NAME="test.service" \
    SETUP_SCRIPT="$TMP/setup.sh" \
    SYSTEMCTL="$TMP/systemctl" \
    SETUP_LOG="$TMP/setup.log" \
    BRANCH=master \
    REMOTE=origin \
    HEALTH_WAIT_SECONDS=0 \
    TIMEOUT_SECONDS=10 \
    "$@" \
    bash "$SCRIPT"
}

setup_calls() {
  if [ -f "$TMP/setup.log" ]; then
    wc -l < "$TMP/setup.log" | tr -d ' '
  else
    printf '0'
  fi
}

last_success() { cat "$TMP/state/last-success"; }
app_head() { git -C "$TMP/app" rev-parse HEAD; }
seed_head() { git -C "$TMP/seed" rev-parse HEAD; }

if ! run_fetchs; then
  fail "bootstrap run failed"
fi
assert_file "$TMP/state/last-success"
assert_eq "$(setup_calls)" "0" "bootstrap tidak boleh menjalankan setup"
assert_eq "$(last_success)" "$(app_head)" "last-success harus HEAD lokal"
ok "bootstrap menulis last-success tanpa setup"

if ! run_fetchs; then
  fail "no-op run failed"
fi
assert_eq "$(setup_calls)" "0" "no-op tidak boleh menjalankan setup"
ok "remote sama dengan last-success tidak menjalankan setup"

printf 'two\n' >> "$TMP/seed/file.txt"
git -C "$TMP/seed" add file.txt
git -C "$TMP/seed" commit -qm two
git -C "$TMP/seed" push -q origin master
remote_two="$(seed_head)"

if ! run_fetchs; then
  fail "update run failed"
fi
assert_eq "$(setup_calls)" "1" "update harus menjalankan setup sekali"
assert_eq "$(app_head)" "$remote_two" "app harus berada di commit remote"
assert_eq "$(last_success)" "$remote_two" "last-success harus commit baru"
ok "commit baru menjalankan setup dan mencatat last-success"

printf 'dirty\n' >> "$TMP/app/file.txt"
if ! run_fetchs; then
  fail "dirty run failed"
fi
assert_eq "$(setup_calls)" "1" "dirty tree harus dilewati"
git -C "$TMP/app" checkout -q -- file.txt
ok "working tree kotor dilewati"

git -C "$TMP/app" checkout -q --detach HEAD
if ! run_fetchs; then
  fail "detached run failed"
fi
assert_eq "$(setup_calls)" "1" "detached HEAD harus dilewati"
git -C "$TMP/app" checkout -q master
ok "detached HEAD dilewati"

touch "$TMP/state/autoupdate.disabled"
if ! run_fetchs; then
  fail "pause run failed"
fi
assert_eq "$(setup_calls)" "1" "pause file harus menghentikan update"
rm -f "$TMP/state/autoupdate.disabled"
ok "pause file menghentikan update"

printf 'three\n' >> "$TMP/seed/file.txt"
git -C "$TMP/seed" add file.txt
git -C "$TMP/seed" commit -qm three
git -C "$TMP/seed" push -q origin master
remote_three="$(seed_head)"

if run_fetchs FAKE_SETUP_FAIL=1; then
  fail "setup gagal harus mengembalikan exit non-zero"
fi
assert_eq "$(setup_calls)" "2" "deploy gagal tetap menjalankan setup"
assert_eq "$(last_success)" "$remote_two" "last-success tidak boleh berubah saat gagal"
assert_file "$TMP/state/fail-count"
assert_eq "$(cat "$TMP/state/fail-count")" "1" "fail-count harus 1"
assert_file "$TMP/state/next-attempt"
ok "deploy gagal mencatat backoff tanpa mengubah last-success"

if ! run_fetchs; then
  fail "backoff run failed"
fi
assert_eq "$(setup_calls)" "2" "backoff harus melewati percobaan berikutnya"
ok "backoff melewati percobaan berikutnya"

git -C "$TMP/app" reset -q --hard "$remote_two"
rm -rf "$TMP/state"
if run_fetchs MAX_FAILURES=1 FAKE_SETUP_FAIL=1; then
  fail "kegagalan yang mencapai batas harus exit non-zero"
fi
assert_file "$TMP/state/autoupdate.disabled"
assert_file "$TMP/state/fail-count"
assert_eq "$(cat "$TMP/state/fail-count")" "1" "fail-count harus 1"
ok "batas kegagalan membuat pause file"

rm -f "$TMP/state/autoupdate.disabled" "$TMP/state/next-attempt" "$TMP/state/fail-count"
printf '%s\n' "$remote_two" > "$TMP/state/last-success"
git -C "$TMP/app" reset -q --hard "$remote_two"
if run_fetchs FAKE_ACTIVE=3 FAKE_SETUP_FAIL=1 MAX_FAILURES=5; then
  fail "service mati harus membuat deploy gagal"
fi
assert_eq "$(app_head)" "$remote_two" "rollback harus mengembalikan HEAD"
grep -q -- "--ref $remote_two" "$TMP/setup.log" || fail "rollback harus memanggil setup --ref"
assert_file "$TMP/state/autoupdate.disabled"
ok "service mati memicu rollback dan pause"

printf 'all deploy tests passed\n'
