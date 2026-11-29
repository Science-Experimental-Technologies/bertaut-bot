#!/usr/bin/env bash
# BERTAUT Discord bot - one-shot VPS setup / repair.
#
# Usage:
#   ./setup.sh                  update, build, install unit, restart service
#   ./setup.sh --no-start       update + build + install unit, do not start
#   ./setup.sh --check          read-only health check
#   ./setup.sh --with-opencode  install/upgrade OpenCode CLI to v2 + Cloudflare WARP
#   ./setup.sh --with-keepalive also install the sandbox keepalive timer
#   ./setup.sh --force          discard tracked changes before pulling
#
# Environment overrides:
#   APP_DIR=$HOME/bertaut-bot
#   REPO_URL=git@github.com:Science-Experimental-Technologies/bertaut-bot.git
#   BRANCH=master
#   NODE_VERSION=22.23.3
#   DISCORD_TOKEN, CLIENT_ID          required when .env is missing
#   POKOWI_PROVIDER=pollinations|opencode
#   POKOWI_OPENCODE_BIN=opencode
#   POKOWI_OPENCODE_PROXY=
#   POKOWI_MODEL=...
#   GITHUB_TOKEN=...                  optional HTTPS clone/pull
#   KEEPALIVE_TARGET=user@host        required for --with-keepalive
#   KEEPALIVE_PORT=22
#
# The script is idempotent. It never prints .env values.

set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/bertaut-bot}"
REPO_URL="${REPO_URL:-git@github.com:Science-Experimental-Technologies/bertaut-bot.git}"
BRANCH="${BRANCH:-master}"
NODE_VERSION="${NODE_VERSION:-22.23.3}"
SERVICE_NAME="bertaut-bot.service"
UNIT_DIR="$HOME/.config/systemd/user"
BACKUP_DIR="${BACKUP_DIR:-$HOME/bertaut-backups}"
USER_NAME="$(id -un)"

export PATH="$HOME/.local/bin:$PATH"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"

DO_START=1
DO_CHECK=0
WITH_KEEPALIVE=0
WITH_OPENCODE=0
FORCE=0
ASKPASS=""

log()  { printf '[setup] %s\n' "$*"; }
warn() { printf '[setup] WARN: %s\n' "$*" >&2; }
die()  { printf '[setup] ERROR: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

usage() {
  sed -n '2,26p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
  case "$1" in
    --no-start) DO_START=0 ;;
    --check) DO_CHECK=1 ;;
    --with-keepalive) WITH_KEEPALIVE=1 ;;
    --with-opencode) WITH_OPENCODE=1 ;;
    --force) FORCE=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown option: $1" ;;
  esac
  shift
done

cleanup() {
  if [ -n "${ASKPASS:-}" ]; then
    rm -f "$ASKPASS"
  fi
  return 0
}
trap cleanup EXIT

ensure_pkg() {
  local bin="$1" pkg="$2"
  have "$bin" && return 0
  if have apt-get && have sudo && sudo -n true 2>/dev/null; then
    log "Installing $pkg"
    sudo apt-get update -y
    sudo apt-get install -y "$pkg"
  else
    die "Missing '$bin'. Install '$pkg' and rerun."
  fi
}

ensure_node() {
  if have node; then
    local major
    major="$(node -p 'process.versions.node.split(".")[0]')"
    if [ "$major" -ge 20 ]; then
      NODE_BIN="$(command -v node)"
      log "Node $(node -v) at $NODE_BIN"
      return 0
    fi
    warn "Node $(node -v) is too old; installing Node $NODE_VERSION"
  fi

  local arch dir url sums
  case "$(uname -m)" in
    x86_64|amd64) arch="x64" ;;
    aarch64|arm64) arch="arm64" ;;
    *) die "Unsupported architecture: $(uname -m)" ;;
  esac

  dir="$HOME/.local/node-v$NODE_VERSION-linux-$arch"
  if [ ! -x "$dir/bin/node" ]; then
    url="https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$arch.tar.gz"
    sums="https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
    log "Downloading Node $NODE_VERSION ($arch)"
    curl -fsSL "$url" -o /tmp/bertaut-node.tar.gz
    curl -fsSL "$sums" -o /tmp/bertaut-node-sums.txt
    (cd /tmp && grep " node-v$NODE_VERSION-linux-$arch.tar.gz$" bertaut-node-sums.txt | sha256sum -c -)
    mkdir -p "$HOME/.local"
    tar -xzf /tmp/bertaut-node.tar.gz -C "$HOME/.local"
    rm -f /tmp/bertaut-node.tar.gz /tmp/bertaut-node-sums.txt
  fi

  mkdir -p "$HOME/.local/bin"
  ln -sf "$dir/bin/node" "$HOME/.local/bin/node"
  ln -sf "$dir/bin/npm" "$HOME/.local/bin/npm"
  ln -sf "$dir/bin/npx" "$HOME/.local/bin/npx"
  export PATH="$HOME/.local/bin:$PATH"
  NODE_BIN="$HOME/.local/bin/node"
  log "Node installed at $NODE_BIN"
}

install_warp() {
  local codename i
  if ! have warp-cli; then
    log "Install Cloudflare WARP (egress non-datacenter untuk OpenCode)"
    ensure_pkg gpg gnupg || return 1
    curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg -o /tmp/bertaut-warp.gpg \
      || { warn "Gagal unduh key WARP"; return 1; }
    sudo gpg --yes --dearmor -o /usr/share/keyrings/cloudflare-warp-archive-keyring.gpg /tmp/bertaut-warp.gpg \
      || { warn "Gagal dearmor key WARP"; return 1; }
    codename="$(. /etc/os-release 2>/dev/null && printf '%s' "${VERSION_CODENAME:-bookworm}")"
    printf 'deb [signed-by=/usr/share/keyrings/cloudflare-warp-archive-keyring.gpg] https://pkg.cloudflareclient.com/ %s main\n' \
      "$codename" | sudo tee /etc/apt/sources.list.d/cloudflare-client.list >/dev/null
    sudo apt-get update -qq >/dev/null 2>&1 || true
    sudo apt-get install -y cloudflare-warp >/dev/null 2>&1 \
      || { warn "Gagal install cloudflare-warp"; return 1; }
  fi

  have warp-cli || { warn "warp-cli tidak tersedia"; return 1; }

  if ! warp-cli --accept-tos registration show >/dev/null 2>&1; then
    log "Registrasi WARP"
    warp-cli --accept-tos registration new >/dev/null 2>&1 || warn "Registrasi WARP gagal"
  fi

  warp-cli --accept-tos mode warp >/dev/null 2>&1 || true
  warp-cli --accept-tos connect >/dev/null 2>&1 || true

  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if warp-cli --accept-tos status 2>/dev/null | grep -q '^Status update: Connected'; then
      log "WARP connected"
      return 0
    fi
    sleep 5
  done

  warn "WARP belum Connected. Cek: warp-cli --accept-tos status"
  return 1
}

install_opencode() {
  local ver
  if have opencode; then
    ver="$(opencode --version 2>/dev/null || true)"
    case "$ver" in
      *2.*) log "OpenCode $ver sudah terpasang" ;;
      *)
        log "Upgrade OpenCode ${ver:-?} ke v2"
        if have sudo && sudo -n true 2>/dev/null; then
          sudo opencode upgrade --method npm || warn "Upgrade OpenCode gagal; lanjut dengan versi sekarang"
        else
          opencode upgrade --method npm || warn "Upgrade OpenCode gagal; lanjut dengan versi sekarang"
        fi
        ;;
    esac
  else
    log "Install OpenCode via npm"
    if have sudo && sudo -n true 2>/dev/null; then
      sudo npm install -g opencode-ai@latest
    else
      npm install -g opencode-ai@latest
    fi
  fi

  have opencode || { warn "OpenCode tidak terpasang. Jalankan: sudo npm install -g opencode-ai@latest"; return 1; }

  install_warp || true

  log "OpenCode $(opencode --version 2>/dev/null) siap."
  if timeout 30 opencode auth list 2>/dev/null | grep -qi 'no authenticated integrations'; then
    warn "Belum login. Jalankan: opencode auth login opencode --method device"
  else
    log "Credential akun OpenCode sudah ada."
  fi

  install_opencode_agent || true
}

install_opencode_agent() {
  local src="$APP_DIR/deploy/opencode/agent/pokowi.md"
  local dst="$HOME/.config/opencode/agent/pokowi.md"

  if [ ! -f "$src" ]; then
    warn "agent file missing in repo: $src"; return 1
  fi

  mkdir -p "$(dirname "$dst")"
  if cmp -s "$src" "$dst"; then
    log "OpenCode agent pokowi sudah terpasang"
  else
    cp "$src" "$dst"
    log "OpenCode agent pokowi dipasang di $dst"
  fi
}

generate_deploy_key() {
  mkdir -p "$HOME/.ssh"
  chmod 700 "$HOME/.ssh"
  ssh-keygen -t ed25519 -N "" -C "bertaut-deploy-$(hostname)" -f "$HOME/.ssh/bertaut_deploy"
  chmod 600 "$HOME/.ssh/bertaut_deploy"
  chmod 644 "$HOME/.ssh/bertaut_deploy.pub"
  warn "Add this public key as a read-only deploy key in GitHub -> repo -> Settings -> Deploy keys:"
  cat "$HOME/.ssh/bertaut_deploy.pub"
}

setup_git_env() {
  if [ -n "${GITHUB_TOKEN:-}" ]; then
    ASKPASS="$(mktemp)"
    cat > "$ASKPASS" <<'EOF'
#!/bin/sh
case "$1" in
  *Username*) printf '%s\n' x-access-token ;;
  *Password*) printf '%s\n' "$GITHUB_TOKEN" ;;
esac
EOF
    chmod 700 "$ASKPASS"
    export GIT_ASKPASS="$ASKPASS"
    export GIT_TERMINAL_PROMPT=0
    REPO_URL="$(printf '%s' "$REPO_URL" | sed -e 's#^git@github.com:#https://github.com/#')"
  elif [ -f "$HOME/.ssh/bertaut_deploy" ]; then
    export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/bertaut_deploy -o IdentitiesOnly=yes"
  fi
}

backup_state() {
  [ -d "$APP_DIR/data" ] || return 0
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  local stamp out
  stamp="$(date +%Y%m%d-%H%M%S)"
  out="$BACKUP_DIR/bertaut-$stamp.tar.gz"
  if [ -f "$APP_DIR/.env" ]; then
    tar -czf "$out" -C "$APP_DIR" data .env
  else
    tar -czf "$out" -C "$APP_DIR" data
  fi
  chmod 600 "$out"
  log "Backup written: $out"
  warn "Backup contains .env secrets; keep it private and store a copy offsite."
}

ensure_repo() {
  if [ -d "$APP_DIR/.git" ]; then
    log "Updating $APP_DIR"
    if [ "$FORCE" -eq 0 ] && [ -n "$(git -C "$APP_DIR" status --porcelain --untracked-files=no)" ]; then
      die "Tracked changes in $APP_DIR. Commit/stash them, or rerun with --force."
    fi
    if [ "$FORCE" -eq 1 ]; then
      git -C "$APP_DIR" reset --hard HEAD
    fi
    if [ -n "${GITHUB_TOKEN:-}" ]; then
      git -C "$APP_DIR" remote set-url origin "$REPO_URL"
    fi
    git -C "$APP_DIR" fetch origin "$BRANCH"
    git -C "$APP_DIR" checkout "$BRANCH"
    git -C "$APP_DIR" pull --ff-only origin "$BRANCH"
  else
    if [ ! -f "$HOME/.ssh/bertaut_deploy" ] && [ -z "${GITHUB_TOKEN:-}" ]; then
      generate_deploy_key
      die "Deploy key generated. Add it to GitHub, then rerun ./setup.sh."
    fi
    log "Cloning $REPO_URL"
    mkdir -p "$(dirname "$APP_DIR")"
    git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
  fi

  if [ -f "$HOME/.ssh/bertaut_deploy" ]; then
    git -C "$APP_DIR" config core.sshCommand "ssh -i $HOME/.ssh/bertaut_deploy -o IdentitiesOnly=yes"
  fi
}

env_value() {
  local key="$1" file="$APP_DIR/.env"
  grep -E "^${key}=" "$file" 2>/dev/null | tail -n 1 | cut -d= -f2- || true
}

set_env() {
  local key="$1" value="$2" file="$APP_DIR/.env" tmp
  tmp="$(mktemp)"
  awk -v k="$key" -v v="$value" 'BEGIN{FS=OFS="="} $1==k {print k"="v; next} {print}' "$file" > "$tmp"
  if ! grep -q "^${key}=" "$file"; then
    printf '%s=%s\n' "$key" "$value" >> "$tmp"
  fi
  mv "$tmp" "$file"
  chmod 600 "$file"
}

ensure_env() {
  local env_file="$APP_DIR/.env" current token client provider

  if [ ! -f "$env_file" ]; then
    cp "$APP_DIR/.env.example" "$env_file"
    chmod 600 "$env_file"
    log "Created $env_file from .env.example"
  fi

  current="$(env_value DISCORD_TOKEN)"
  if [ -z "$current" ] || [ "$current" = "your-bot-token" ]; then
    token="${DISCORD_TOKEN:-}"
    if [ -z "$token" ]; then
      if [ -t 0 ]; then
        read -r -s -p "DISCORD_TOKEN: " token
        echo
      else
        die "DISCORD_TOKEN is required (set the env var or run interactively)."
      fi
    fi
    set_env DISCORD_TOKEN "$token"
  fi

  current="$(env_value CLIENT_ID)"
  if [ -z "$current" ] || [ "$current" = "your-application-id" ]; then
    client="${CLIENT_ID:-}"
    if [ -z "$client" ]; then
      if [ -t 0 ]; then
        read -r -p "CLIENT_ID: " client
      else
        die "CLIENT_ID is required (set the env var or run interactively)."
      fi
    fi
    set_env CLIENT_ID "$client"
  fi

  if [ -n "${POKOWI_PROVIDER:-}" ]; then
    set_env POKOWI_PROVIDER "$POKOWI_PROVIDER"
  elif ! grep -q '^POKOWI_PROVIDER=' "$env_file"; then
    set_env POKOWI_PROVIDER pollinations
  fi

  provider="$(env_value POKOWI_PROVIDER)"
  if [ "$provider" = "opencode" ]; then
    if [ -n "${POKOWI_OPENCODE_BIN:-}" ]; then
      set_env POKOWI_OPENCODE_BIN "$POKOWI_OPENCODE_BIN"
    elif ! grep -q '^POKOWI_OPENCODE_BIN=' "$env_file"; then
      set_env POKOWI_OPENCODE_BIN opencode
    fi
    if [ -n "${POKOWI_OPENCODE_PROXY:-}" ]; then
      set_env POKOWI_OPENCODE_PROXY "$POKOWI_OPENCODE_PROXY"
    elif ! grep -q '^POKOWI_OPENCODE_PROXY=' "$env_file"; then
      set_env POKOWI_OPENCODE_PROXY ""
    fi
    if [ -n "${POKOWI_MODEL:-}" ]; then
      set_env POKOWI_MODEL "\"$POKOWI_MODEL\""
    elif ! grep -q '^POKOWI_MODEL=' "$env_file"; then
      set_env POKOWI_MODEL '"opencode/deepseek-v4.1-flash-free#high"'
    fi
    if ! have "${POKOWI_OPENCODE_BIN:-opencode}"; then
      warn "POKOWI_PROVIDER=opencode tapi binary '${POKOWI_OPENCODE_BIN:-opencode}' belum ada. Jalankan: ./setup.sh --with-opencode"
    fi
  fi

  chmod 600 "$env_file"
}

write_unit() {
  mkdir -p "$UNIT_DIR"
  cat > "$UNIT_DIR/$SERVICE_NAME" <<EOF
[Unit]
Description=BERTAUT Discord Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
EnvironmentFile=$APP_DIR/.env
ExecStart=$NODE_BIN $APP_DIR/dist/index.js
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=bertaut-bot

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
}

install_keepalive() {
  local target="${KEEPALIVE_TARGET:-}" port="${KEEPALIVE_PORT:-22}"
  [ -n "$target" ] || die "--with-keepalive requires KEEPALIVE_TARGET=user@host"

  if [ ! -f "$HOME/.ssh/keepalive_ed25519" ]; then
    ssh-keygen -t ed25519 -N "" -C "bertaut-keepalive" -f "$HOME/.ssh/keepalive_ed25519"
  fi

  mkdir -p "$HOME/.ssh"
  touch "$HOME/.ssh/authorized_keys"
  chmod 600 "$HOME/.ssh/authorized_keys"
  grep -qF "$(cat "$HOME/.ssh/keepalive_ed25519.pub")" "$HOME/.ssh/authorized_keys" \
    || cat "$HOME/.ssh/keepalive_ed25519.pub" >> "$HOME/.ssh/authorized_keys"

  cat > "$APP_DIR/keepalive.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
SSH_KEY="\$HOME/.ssh/keepalive_ed25519"
TARGET="$target"
PORT="$port"
LOG="$APP_DIR/keepalive.log"
mkdir -p "\$(dirname "\$LOG")"
if ssh -p "\$PORT" -i "\$SSH_KEY" -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 "\$TARGET" "date -u +%FT%TZ" >/dev/null 2>&1; then
  printf '%s keepalive ok\n' "\$(date -u +%FT%TZ)" >> "\$LOG"
else
  printf '%s keepalive FAILED\n' "\$(date -u +%FT%TZ)" >> "\$LOG"
  exit 1
fi
tail -n 1000 "\$LOG" > "\$LOG.tmp" && mv "\$LOG.tmp" "\$LOG"
EOF
  chmod 700 "$APP_DIR/keepalive.sh"

  cat > "$UNIT_DIR/bertaut-keepalive.service" <<EOF
[Unit]
Description=BERTAUT VPS keepalive via self SSH
After=network-online.target

[Service]
Type=oneshot
ExecStart=$APP_DIR/keepalive.sh
EOF

  cat > "$UNIT_DIR/bertaut-keepalive.timer" <<EOF
[Unit]
Description=Run BERTAUT VPS keepalive every 25 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=25min
AccuracySec=1min
Persistent=true
Unit=bertaut-keepalive.service

[Install]
WantedBy=timers.target
EOF

  systemctl --user daemon-reload
  systemctl --user enable --now bertaut-keepalive.timer
  log "Keepalive timer enabled."
}

check() {
  local rc=0 key value provider bin
  have node || { warn "node not found"; rc=1; }
  have git  || { warn "git not found"; rc=1; }
  have npm  || { warn "npm not found"; rc=1; }

  if [ -d "$APP_DIR/.git" ]; then
    log "repo: $APP_DIR"
  else
    warn "repo not found: $APP_DIR"; rc=1
  fi

  if [ -f "$APP_DIR/.env" ]; then
    for key in DISCORD_TOKEN CLIENT_ID; do
      value="$(env_value "$key")"
      if [ -z "$value" ] || [ "$value" = "your-bot-token" ] || [ "$value" = "your-application-id" ]; then
        warn "$key missing/placeholder in .env"; rc=1
      fi
    done
    log "provider: $(env_value POKOWI_PROVIDER)"
    provider="$(env_value POKOWI_PROVIDER)"
    if [ "$provider" = "opencode" ]; then
      bin="$(env_value POKOWI_OPENCODE_BIN)"
      if [ -z "$bin" ] || ! command -v "$bin" >/dev/null 2>&1; then
        warn "POKOWI_OPENCODE_BIN not executable: ${bin:-<empty>}"; rc=1
      elif timeout 25 "$bin" auth list 2>/dev/null | grep -qi 'no authenticated integrations'; then
        warn "OpenCode belum login (anonymous); jalankan: $bin auth login opencode --method device"; rc=1
      fi
      if [ ! -f "$HOME/.config/opencode/agent/pokowi.md" ]; then
        warn "OpenCode agent pokowi belum terpasang; jalankan ./setup.sh --with-opencode"; rc=1
      fi
      if ! have warp-cli; then
        warn "warp-cli tidak ada; egress datacenter akan kena 429 (jalankan: ./setup.sh --with-opencode)"; rc=1
      elif ! warp-cli --accept-tos status 2>/dev/null | grep -q '^Status update: Connected'; then
        warn "WARP belum Connected; OpenCode akan kena 429. Jalankan: warp-cli --accept-tos connect"; rc=1
      fi
    fi
  else
    warn ".env missing"; rc=1
  fi

  if [ -f "$APP_DIR/dist/index.js" ]; then
    log "build: dist/index.js present"
  else
    warn "build missing: dist/index.js"; rc=1
  fi

  if systemctl --user is-enabled "$SERVICE_NAME" >/dev/null 2>&1; then
    log "service: enabled"
  else
    warn "service: not enabled"; rc=1
  fi

  if systemctl --user is-active "$SERVICE_NAME" >/dev/null 2>&1; then
    log "service: active"
  else
    warn "service: inactive"
  fi

  return "$rc"
}

main() {
  if [ "$DO_CHECK" -eq 1 ]; then
    check
    exit $?
  fi

  ensure_pkg git git
  ensure_pkg curl curl
  ensure_pkg tar tar

  setup_git_env
  backup_state
  ensure_node
  ensure_repo
  ensure_env

  if [ "$WITH_OPENCODE" -eq 1 ]; then
    install_opencode
  fi

  cd "$APP_DIR"
  if [ -f package-lock.json ]; then
    npm ci --include=dev --no-audit --no-fund
  else
    npm install --include=dev --no-audit --no-fund
  fi
  npm test
  npm run build

  if ! loginctl show-user "$USER_NAME" -p Linger 2>/dev/null | grep -q 'Linger=yes'; then
    loginctl enable-linger "$USER_NAME" 2>/dev/null || warn "Run: sudo loginctl enable-linger $USER_NAME"
    sleep 1
  fi

  write_unit
  systemctl --user enable "$SERVICE_NAME"

  if [ "$DO_START" -eq 1 ]; then
    systemctl --user restart "$SERVICE_NAME"
    sleep 2
    systemctl --user --no-pager status "$SERVICE_NAME" || true
  else
    log "Service enabled but not started (--no-start)."
  fi

  if [ "$WITH_KEEPALIVE" -eq 1 ]; then
    install_keepalive
  fi

  log "Done. App: $APP_DIR"
}

main "$@"
