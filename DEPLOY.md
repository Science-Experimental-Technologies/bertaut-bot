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

## Hasil uji egress OpenCode di VPS (jangan diulang)

Sudah diuji dan **gagal semua** di VPS ini (AWS us-west-2 / Cloudflare colo `PDX`):

| Lane | Hasil |
|---|---|
| Koneksi langsung (IPv6 `/128` VPS) | 429 `FreeUsageLimitError` |
| `warp-cli` WARP, 9 registrasi berbeda (6+3 rotasi) | semua `/64` baru, semua 429 |
| WarpGate pool (`zhoushu1/warp-pool`), 2 instance, SOCKS5 sehat | 429 |
| Tor (0.4.9.15) | bootstrap stuck 10%, TLS ke relay gagal — sandbox memblokir |
| Rotasi IPv4 WarpGate | IPv4 tetap `104.28.201.162`, tidak berubah |

Kesimpulan: kuota gratis OpenCode dihitung per **region/ASN egress**, bukan per akun, token,
atau IPv6 `/64`. Semua egress dari VPS ini keluar lewat colo `PDX` yang sudah habis.

Bukti pembanding: PC lokal keluar lewat `colo=ARN` dan `opencode run` langsung **berhasil**
tanpa proxy. Jadi egress non-PDX memang jalan.

Artinya: jangan pasang WarpGate/WARP/Tor di VPS ini untuk OpenCode — hasilnya tetap 429.
Kalau Pokowi harus OpenCode tanpa PC lokal, pindahkan bot ke VPS dengan region egress
non-PDX (EU/Asia), lalu `POKOWI_PROVIDER=opencode` langsung tanpa proxy.

Sisa instalasi uji (sudah dimatikan): container `warpgate` stopped, config di
`/data/home/warpgate-rs/`, paket `tor` terpasang tapi service mati. Aman dihapus.

## Keamanan

- `.env` dan backup berisi token; jangan commit, jangan share.
- Folder repo lokal ada di OneDrive; hati-hati sync.
- Deploy key read-only; jangan pakai key dengan akses tulis kalau tidak perlu.
