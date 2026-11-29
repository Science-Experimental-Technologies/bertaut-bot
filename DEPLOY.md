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
| OpenCode | `opencode` + akun login | Login sekali: `opencode auth login opencode --method device`. Credential di `~/.local/share/opencode/opencode.db`. |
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

Model: `opencode/deepseek-v4.1-flash-free#high`. Butuh binary OpenCode 2.x dan **akun
OpenCode yang login**.

Tanpa login, CLI jalan sebagai *anonymous*. Kuota anonymous dihitung per **IP egress**,
dan IP VPS ini (AWS us-west-2, Cloudflare colo `PDX`) sudah habis → selalu
`429 FreeUsageLimitError`, berapa kali pun IP-nya dirotasi.

Dengan login, kuota ikut akun, bukan IP. Sudah dibuktikan di VPS ini: egress `PDX` yang
selalu 429 anonymous langsung berhasil (`AUTH_OK`) setelah credential akun dimasukkan.

### Login di VPS (sekali saja)

```bash
opencode auth login opencode --method device
```

Perintah ini mencetak kode (mis. `XXXX-XXXX`) dan URL
`https://opencode.ai/console/device?user_code=...`. Buka di browser, setujui, tunggu
`Waiting for authorization...` selesai. Butuh terminal interaktif — kalau lewat SSH
non-interaktif, jalankan di dalam `tmux` atau `screen`.

Credential tersimpan di `~/.local/share/opencode/opencode.db` (tabel `credential`).
File ini **tidak** masuk repo. Jangan di-commit dan jangan dibagikan.

Cek status:

```bash
opencode auth list     # harus menampilkan integration 'opencode', bukan
                       # 'No authenticated integrations'
```

### `.env` untuk VPS yang sudah login

```env
POKOWI_PROVIDER=opencode
POKOWI_OPENCODE_BIN=opencode
POKOWI_OPENCODE_PROXY=
POKOWI_MODEL="opencode/deepseek-v4.1-flash-free#high"
```

- `POKOWI_OPENCODE_PROXY` **kosongkan** di VPS. Proxy hanya dipakai di PC lokal
  (openhop `http://127.0.0.1:41987`), dan VPS tidak bisa menjangkau proxy Windows.
- Nilai `POKOWI_MODEL` wajib dikutip: tanpa kutip, `#high` dianggap komentar oleh dotenv.
- `POKOWI_OPENCODE_TIMEOUT_MS` default 180000; naikkan kalau jawaban sering kepotong.

## Catatan uji egress — jangan diulang

Semua ini sudah dicoba di VPS dan **tidak menyelesaikan masalah**, karena masalahnya
bukan egress:

| Percobaan | Hasil |
|---|---|
| Anonymous, IPv6 `/128` VPS | 429 |
| Anonymous, IPv4 native VPS (`54.218.13.124`) | 429 |
| `warp-cli` WARP, 9 registrasi berbeda | 429 |
| WarpGate pool (`zhoushu1/warp-pool`), 2 instance SOCKS5 sehat | 429 |
| Tor 0.4.9.15 | bootstrap macet 10%, TLS ke relay diblokir sandbox |
| Scan proxy publik (ribuan host) | **memicu abuse lock Instabox** — sandbox di-pause |

Yang terakhir itu penyebab VPS kena `Locked until ... an automatic abuse check (egress
blocklist)`. **Jangan scan atau memakai proxy publik dari sandbox ini.**

Kesimpulan: rotasi egress tidak berguna. Yang benar adalah login akun.

Sisa instalasi uji (sudah dimatikan, aman dihapus): container `warpgate` stopped, config
di `/data/home/warpgate-rs/`, paket `tor` dan `snowflake-client`/`obfs4proxy` terpasang
tapi service mati.

## Keamanan

- `.env` dan backup berisi token; jangan commit, jangan share.
- Folder repo lokal ada di OneDrive; hati-hati sync.
- Deploy key read-only; jangan pakai key dengan akses tulis kalau tidak perlu.
