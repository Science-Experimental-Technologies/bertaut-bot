#!/usr/bin/env bash
# Pasang dependensi Spotify -> VC bridge: ffmpeg + go-librespot.
# Idempotent, aman dijalankan ulang oleh setup.sh.
set -euo pipefail

VERSION="${GO_LIBRESPOT_VERSION:-0.10.8}"
BIN_DIR="${BIN_DIR:-$HOME/.local/bin}"
CONFIG_DIR="${SPOTIFY_CONFIG_DIR:-$HOME/.config/go-librespot}"

log() { printf '[spotify] %s\n' "$*"; }
warn() { printf '[spotify] warning: %s\n' "$*" >&2; }
have() { command -v "$1" >/dev/null 2>&1; }

install_ffmpeg() {
  if have ffmpeg; then
    log "ffmpeg sudah terpasang ($(ffmpeg -version 2>/dev/null | head -n1 | cut -d' ' -f1-3))"
    return
  fi

  if have apt-get; then
    log "install ffmpeg via apt"
    sudo -n apt-get update -qq >/dev/null 2>&1 || warn "apt-get update gagal"
    sudo -n DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg >/dev/null
  else
    warn "ffmpeg tidak ada dan apt-get tidak tersedia"
  fi
}

install_go_librespot() {
  if have go-librespot; then
    log "go-librespot sudah terpasang di $(command -v go-librespot)"
    return
  fi

  local arch tmp url
  case "$(uname -m)" in
    x86_64|amd64) arch="x86_64" ;;
    aarch64|arm64) arch="arm64" ;;
    *) warn "arsitektur $(uname -m) tidak didukung rilis go-librespot"; return 1 ;;
  esac

  url="https://github.com/devgianlu/go-librespot/releases/download/v${VERSION}/go-librespot_linux_${arch}.tar.gz"
  tmp="$(mktemp -d)"

  log "unduh go-librespot v${VERSION} (${arch})"
  if ! curl -fsSL "$url" -o "$tmp/go-librespot.tar.gz"; then
    rm -rf "$tmp"
    warn "unduhan go-librespot gagal: $url"
    return 1
  fi

  if ! tar -xzf "$tmp/go-librespot.tar.gz" -C "$tmp" go-librespot; then
    rm -rf "$tmp"
    warn "arsip go-librespot tidak valid"
    return 1
  fi

  mkdir -p "$BIN_DIR"
  install -m 0755 "$tmp/go-librespot" "$BIN_DIR/go-librespot"
  rm -rf "$tmp"
  log "go-librespot terpasang di $BIN_DIR/go-librespot"
}

prepare_config_dir() {
  mkdir -p "$CONFIG_DIR"
  chmod 700 "$CONFIG_DIR"
  log "config dir siap: $CONFIG_DIR (config.yml ditulis bot saat start)"
}

main() {
  install_ffmpeg
  install_go_librespot
  prepare_config_dir
  log "selesai. Pairing: systemctl --user restart bertaut-bot, lalu /spotify pair"
}

main "$@"
