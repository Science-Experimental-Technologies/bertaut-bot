# Deploy & Recovery — BERTAUT Bot

Panduan singkat untuk memasang ulang bot di VPS baru atau memperbaiki VPS yang bermasalah.

## Satu perintah

```bash
git clone git@github.com:Science-Experimental-Technologies/bertaut-bot.git ~/bertaut-bot
cd ~/bertaut-bot
chmod +x setup.sh
./setup.sh --check          # lihat kondisi, tidak mengubah apa pun
DISCORD_TOKEN=... CLIENT_ID=... ./setup.sh
```

`setup.sh` idempotent. Kalau `.env` belum ada, script membuatnya dari `.env.example` dan meminta token. Untuk VPS tanpa akses SSH GitHub, set `GITHUB_TOKEN` atau tambahkan deploy key.

## Yang dilakukan setup.sh

1. Install `git`, `curl`, `tar` kalau belum ada (butuh sudo non-interaktif).
2. Pastikan Node >= 20; kalau tidak ada, download Node 22.23.3 ke `~/.local` dan verifikasi SHA256.
3. Clone/pull repo (`--force` untuk membuang perubahan tracked).
4. Backup `data/` + `.env` ke `~/bertaut-backups/` (chmod 700/600).
5. Buat/rapikan `.env` (chmod 600), termasuk `POKOWI_*`.
6. `npm ci --include=dev`, `npm test`, `npm run build`.
7. Tulis unit systemd user `bertaut-bot.service`, enable, restart (kecuali `--no-start`).
8. Enable linger supaya service tetap jalan setelah logout.

Opsi:

- `--check` — read-only health check.
- `--no-start` — install + build, jangan start service.
- `--force` — `git reset --hard HEAD` sebelum pull.
- `--with-keepalive` — pasang timer keepalive (butuh `KEEPALIVE_TARGET=user@host`).

Environment override: `APP_DIR`, `REPO_URL`, `BRANCH`, `NODE_VERSION`, `DISCORD_TOKEN`, `CLIENT_ID`, `POKOWI_PROVIDER`, `POKOWI_OPENCODE_BIN`, `POKOWI_OPENCODE_PROXY`, `POKOWI_MODEL`, `GITHUB_TOKEN`, `KEEPALIVE_TARGET`, `KEEPALIVE_PORT`, `BACKUP_DIR`.

## Yang TIDAK ada di repo (harus disiapkan di VPS)

| Item | Lokasi | Catatan |
|---|---|---|
| `.env` | `~/bertaut-bot/.env` | Token Discord, `CLIENT_ID`. Jangan commit. |
| Systemd unit | `~/.config/systemd/user/bertaut-bot.service` | Dibuat `setup.sh`. |
| Keepalive | `keepalive.sh`, unit + timer | Opsional, sandbox-specific. |
| Deploy key | `~/.ssh/bertaut_deploy` | Buat baru di VPS baru, tambahkan ke GitHub Deploy Keys. |
| Data runtime | `~/bertaut-bot/data/*.json` | Ticket/panel state; di-backup `setup.sh`. |
| Build | `dist/`, `node_modules/` | Dibuat `setup.sh`. |
| OpenCode | `opencode` + proxy | VPS belum bisa memakai proxy openhop Windows. |
| Legacy | `ticket-bot.js*`, `test.sh`, `package.json.bak.*` | Tidak dipakai; aman dihapus. |

## Restore dari backup

```bash
ls -lt ~/bertaut-backups/
tar -xzf ~/bertaut-backups/bertaut-YYYYmmdd-HHMMSS.tar.gz -C ~/bertaut-bot
```

## Service

```bash
systemctl --user status bertaut-bot.service
systemctl --user restart bertaut-bot.service
journalctl --user -u bertaut-bot.service -n 100 --no-pager
```

## Penting: satu instance saja

Jangan jalankan bot VPS dan bot lokal bersamaan — dua koneksi Discord = balasan dobel. Saat ini bot lokal Windows yang aktif; service VPS `inactive`.

## Provider OpenCode

- Bot lokal memakai `opencode/deepseek-v4.1-flash-free#high` lewat binary OpenCode 2.2.7 + proxy openhop `127.0.0.1:41987`.
- VPS tidak bisa menjangkau proxy Windows (remote port forwarding dimatikan).
- Di VPS, gunakan `POKOWI_PROVIDER=pollinations` (default) atau pasang egress OpenCode sendiri.
- Kalau `POKOWI_MODEL` mengandung `#`, tulis dengan tanda kutip di `.env`:
  `POKOWI_MODEL="opencode/deepseek-v4.1-flash-free#high"` — tanpa kutip, `#` dianggap komentar oleh dotenv.

## Keamanan

- `.env` dan backup berisi token; jangan commit, jangan share.
- Folder repo lokal ada di OneDrive; hati-hati sync.
- Deploy key read-only; jangan pakai key dengan akses tulis kalau tidak perlu.
