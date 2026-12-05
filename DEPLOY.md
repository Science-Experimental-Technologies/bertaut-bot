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
5. Buat/rapikan `.env` (chmod 600), termasuk `BERTAUT_*`.
6. `npm ci --include=dev`, `npm test`, `npm run build`.
7. Tulis unit systemd user `bertaut-bot.service`, enable, restart (kecuali `--no-start`).
8. Enable linger supaya service tetap jalan setelah logout.

Opsi:

- `--check` — read-only health check.
- `--no-start` — install + build, jangan start service.
- `--force` — `git reset --hard HEAD` sebelum pull.
- `--with-opencode` — install/upgrade OpenCode CLI ke v2 + Cloudflare WARP (tetap perlu login sekali).
- `--with-keepalive` — pasang timer keepalive (butuh `KEEPALIVE_TARGET=user@host`).
- `--ref <ref>` — deploy tag/branch/commit tertentu (detached HEAD), default `master`. Dipakai untuk rollback.

Environment override: `APP_DIR`, `REPO_URL`, `BRANCH`, `NODE_VERSION`, `DISCORD_TOKEN`, `CLIENT_ID`, `BERTAUT_PROVIDER`, `BERTAUT_OPENCODE_BIN`, `BERTAUT_OPENCODE_PROXY`, `BERTAUT_MODEL`, `GITHUB_TOKEN`, `KEEPALIVE_TARGET`, `KEEPALIVE_PORT`, `BACKUP_DIR`.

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

## Deploy refactor Sapphire

Stack baru: `@sapphire/framework@5.5.1` (termasuk logger bawaan), `zod`. Tidak ada
database; state tiket/panel tetap JSON di `data/` dengan format yang sama.

Urutan deploy:

1. `npm ci` (sudah termasuk di `setup.sh`).
2. `npm test` dan `npm run build` — gate harus hijau.
3. Restart service, lalu cek log: 6 slash command terdaftar
   (`/ping`, `/info`, `/serverinfo`, `/chatbot-status`, `/ticket-panel`,
   `/verification-panel`) dan panel tidak dobel.
4. Smoke test: buka/tutup tiket, hapus satu channel tiket manual lalu pastikan record
   ikut terhapus, tombol verifikasi, satu balasan Riski di `#💬｜general`, `/info`
   menampilkan 12 field.

Kalau ada masalah, rollback dengan tag yang dibuat sebelum refactor:

```bash
./setup.sh --ref pre-refactor
```

## Restore dari backup

```bash
ls -lt ~/bertaut-backups/
tar -xzf ~/bertaut-backups/bertaut-YYYYmmdd-HHMMSS.tar.gz -C ~/bertaut-bot
```

## Rollback ke ref tertentu

`setup.sh` selalu checkout `master` lalu `git pull`, jadi checkout manual di VPS akan
dibatalkan pada deploy berikutnya. Pakai flag `--ref`:

```bash
cd ~/bertaut-bot
./setup.sh --ref pre-refactor        # tag state sebelum refactor Sapphire
./setup.sh                          # kembali ke master
```

Untuk ref selain `master`, script menjalankan `git fetch --tags --force origin` lalu
`git checkout --detach <ref>` tanpa pull. `--ref` bisa berupa tag, branch, atau commit.

## Service

```bash
systemctl --user status bertaut-bot.service
systemctl --user restart bertaut-bot.service
journalctl --user -u bertaut-bot.service -n 100 --no-pager
```

## Auto-update (systemd timer)

Pasang sekali:

```bash
cd ~/bertaut-bot
./setup.sh --with-autoupdate
```

Timer `bertaut-update.timer` mengecek `origin/master` tiap 5 menit. `fetchs.sh` hanya
menjalankan `setup.sh` kalau SHA remote berbeda dari deploy sukses terakhir; tidak pernah
membuang perubahan lokal, dan skip kalau branch bukan `master` atau detached HEAD.

State di `~/.config/bertaut-bot`:

- `last-success` — commit yang terakhir sukses.
- `last-attempt`, `fail-count`, `next-attempt` — backoff setelah gagal.
- `autoupdate.disabled` — pause manual.
- `update.lock` — mencegah dua update bersamaan.

Operasional:

```bash
systemctl --user status bertaut-update.timer
systemctl --user list-timers bertaut-update.timer
journalctl --user -u bertaut-update.service -n 50 --no-pager
touch ~/.config/bertaut-bot/autoupdate.disabled   # pause
rm ~/.config/bertaut-bot/autoupdate.disabled      # resume
./setup.sh --check                                # status autoupdate
```

Kalau deploy gagal, service tetap menjalankan build lama dan `last-success` tidak berubah;
percobaan berikutnya memakai backoff. Rollback otomatis hanya kalau service mati dan HEAD
sudah pindah. Setelah 5 kegagalan berturut-turut timer pause sendiri.

## Penting: satu instance saja

Jangan jalankan bot VPS dan bot lokal bersamaan — dua koneksi Discord = balasan dobel. Saat ini bot VPS yang aktif; bot lokal harus dimatikan.

## Provider OpenCode — rantai 3 tier

Setiap balasan mencoba tier berikut sampai ada yang menjawab:

| Tier | Model | Butuh |
|---|---|---|
| 1 (utama) | `nvidia/stepfun-ai/step-5-preview` | credential NVIDIA |
| 2 (opsional) | `BERTAUT_OPENCODE_FALLBACK_MODEL`, mis. `opencode/mimo-v2.6-flash-free` | akun console OpenCode |
| 3 | Pollinations `openai-fast` | jaringan saja |

Tier 1 dipilih karena NVIDIA menyediakan kuota model secara resmi untuk pemegang API key,
dan `step-5-preview` paling konsisten meniru gaya chat Gen-Z: 7-16 detik per balasan,
grammar bersih, slang tidak ditumpuk. Model yang lebih besar (`mistral-large`,
`kimi-k3.1-pro`) memang lebih pintar tapi 70-150 detik per balasan, terlalu lambat untuk
Discord. `nemotron-3.5-lightning` cepat tapi sering mengarang kata.
Tier 2 mati kalau `BERTAUT_OPENCODE_FALLBACK_MODEL` kosong. Tier 3 mati kalau
`BERTAUT_FALLBACK_PROVIDER=none`.

Semua tier 1–2 dijalankan lewat agent `bertaut` (tanpa tool apa pun). Perpindahan tier
hanya terjadi pada `RateLimitError`; error lain (mis. `provider.no-route`, model salah)
langsung dilempar dan muncul di log staff, bukan ditelan diam-diam.

```env
BERTAUT_PROVIDER=opencode
BERTAUT_OPENCODE_BIN=opencode
BERTAUT_OPENCODE_AGENT=bertaut
BERTAUT_OPENCODE_PROXY=
BERTAUT_MODEL=nvidia/stepfun-ai/step-5-preview
BERTAUT_OPENCODE_FALLBACK_MODEL=opencode/mimo-v2.6-flash-free
BERTAUT_FALLBACK_PROVIDER=pollinations
BERTAUT_FALLBACK_MODEL=openai-fast
```

### Impor credential NVIDIA

Di mesin yang sudah punya key-nya:

```bash
opencode auth export            # JANGAN dibagikan, isinya token
```

Simpan hanya entri `nvidia` ke file JSON, lalu di VPS:

```bash
opencode auth import /path/nvidia.json && rm /path/nvidia.json
opencode auth list              # harus ada 'Nvidia'
```

File key jangan ditinggal di disk dan jangan pernah masuk repo.

### Model free OpenCode (tier 2)

Model free seperti `opencode/mimo-v2.6-flash-free` punya kuota **jumlah pesan per hari
per akun**. Kalau habis, TUI dan CLI sama-sama menampilkan "You've used today's free
messages" dan reset pada jam yang tertulis di TUI. Itu sebabnya tier 3 ada.

Varian (`#low`, `#high`, ...) hanya ada di sebagian model. Model yang tidak punya varian
akan menolak dengan `provider.no-route: Variant unavailable`. Cek dulu dengan:

```bash
opencode models | grep <nama-model>
opencode --standalone run -m "opencode/<model>#<varian>" "tes"
```

Tanpa login, CLI jalan sebagai *anonymous* dan kuota dihitung per **IP egress**; IP
datacenter VPS sudah habis → `429 FreeUsageLimitError`.

Login saja **tidak cukup** di VPS. Terbukti: credential yang sama berhasil dari PC lokal
(IP residensial, `colo=ARN`) tetapi tetap 429 dari IP native AWS VPS (`34.209.99.76`,
`2600:1f14:34cf:7b36::/64`). Artinya IP datacenter diblokir untuk free tier, terlepas
dari akun.

Yang membuatnya jalan: **satu koneksi Cloudflare WARP** (IP konsumen Cloudflare, bukan
AWS). Dengan WARP aktif + login, model free langsung menjawab (`VPS_LOGIN_OK`, cost 0).

### WARP (wajib di VPS)

`./setup.sh --with-opencode` sudah mengurus ini: pasang `cloudflare-warp`, registrasi
sekali, `mode warp`, lalu `connect`. `warp-svc` enabled, jadi otomatis nyala setelah
reboot. Cek manual:

```bash
warp-cli --accept-tos status        # harus 'Status update: Connected'
curl -s https://www.cloudflare.com/cdn-cgi/trace | grep -E '^(ip|colo)='
```

Ini **bukan** rotasi: satu registrasi, satu tunnel, dipakai terus. Jangan dihapus/dibuat
ulang kecuali benar-benar perlu.

### Login di VPS (sekali saja)

```bash
opencode auth login opencode --method device
```

Perintah ini mencetak kode (mis. `XXXX-XXXX`) dan URL
`https://opencode.ai/console/device?user_code=...`. Buka di browser, setujui, tunggu
`Waiting for authorization...` selesai. Butuh terminal interaktif — kalau lewat SSH
non-interaktif, jalankan di dalam `tmux`/`screen` atau dengan `setsid nohup` lalu baca
log-nya.

Credential tersimpan di `~/.local/share/opencode/opencode.db` (tabel `credential`).
File ini **tidak** masuk repo. Jangan di-commit dan jangan dibagikan.

Cek status:

```bash
opencode auth list     # harus menampilkan integration 'opencode', bukan
                       # 'No authenticated integrations'
```

### Sesi OpenCode bersifat sementara

Setiap `opencode run` membuat satu sesi baru di `~/.local/share/opencode/opencode.db`
(`session_v2`, `session_message`, `session_part`). Bot tidak memakai `--continue`, jadi
`OpenCodeCliClient` langsung menghapus sesi itu lewat `opencode session delete <id>`
setelah balasan terkirim.

Kalau butuh memeriksa sesi untuk debugging, matikan dulu botnya, lalu jalankan
`opencode run` manual — sesi manual itu tidak dihapus oleh bot.

Cek pertumbuhan disk:

```bash
du -sh ~/.local/share/opencode
sqlite3 ~/.local/share/opencode/opencode.db 'select count(*) from session_v2'
```

### `.env` untuk VPS yang sudah login + WARP

```env
BERTAUT_PROVIDER=opencode
BERTAUT_OPENCODE_BIN=opencode
BERTAUT_OPENCODE_PROXY=
BERTAUT_MODEL=opencode/mimo-v2.6-flash-free
```

- `BERTAUT_OPENCODE_PROXY` **kosongkan** di VPS. WARP sudah menangani egress di level
  sistem; proxy hanya dipakai di PC lokal (openhop `http://127.0.0.1:41987`).
- Kalau modelnya memakai varian (`...-free#high`), nilainya **wajib dikutip**:
  `BERTAUT_MODEL="opencode/deepseek-v4.1-flash-free#high"` — tanpa kutip, `#` dianggap
  komentar oleh dotenv.
- `BERTAUT_OPENCODE_TIMEOUT_MS` default 180000; naikkan kalau jawaban sering kepotong.

## Mode chatbot: Riski tidak punya tool

Riski adalah chatbot, bukan agent. Tiga lapis menjaga itu:

1. **Agent `bertaut`** — `deploy/opencode/agent/bertaut.md`, dipasang oleh
   `./setup.sh --with-opencode` ke `~/.config/opencode/agent/bertaut.md`.
   Seluruh tool di frontmatter bernilai `false` (termasuk `"*"`, `shell`, `execute`,
   `webfetch`, `websearch`, `browser`, `lsp`, `subagent`), dan `steps: 1` memaksa satu
   putaran teks. Bot mengirim `opencode run --agent bertaut ...`.
2. **MCP dimatikan per-spawn** — `OpenCodeCliClient` menyetel
   `OPENCODE_CONFIG_CONTENT` yang men-disable `instabox` dan `open-computer-use`,
   jadi tool MCP Instabox tidak ikut termuat.
3. **Environment dibersihkan** — semua variabel `DISCORD_*` dan `BERTAUT_*` dibuang
   dari proses anak, sehingga `DISCORD_TOKEN` tidak pernah masuk ke OpenCode.

Cek agent terdaftar:

```bash
opencode debug agents | grep -A3 '"id": "bertaut"'
```

`./setup.sh --check` akan gagal kalau file agent belum terpasang.

### Fallback Pollinations

Kalau OpenCode membalas rate limit (`429`/`FreeUsageLimitError`), bot otomatis
mencoba Pollinations sekali, lalu menjawab dari sana. Error lain tidak memicu
fallback. Atur di `.env`:

```env
BERTAUT_FALLBACK_PROVIDER=pollinations   # atau none
BERTAUT_FALLBACK_MODEL=openai-fast
```

Ini bukan sekadar jaring pengaman: kuota gratis OpenCode adalah **jumlah pesan
per hari per akun**, bukan per IP. Kalau habis, TUI dan CLI sama-sama menampilkan
"You've used today's free messages" dan reset pada jam yang tertulis di TUI.
Selama sisa hari itu, semua balasan Riski datang dari Pollinations. Karena itu
fallback sebaiknya jangan dimatikan (`none`) di VPS.

Cek cepat bahwa jalur fallback hidup (OpenCode 429 → Pollinations menjawab):

```bash
cd ~/bertaut-bot && node -e '
const {OpenCodeCliClient}=require("./dist/chat/OpenCodeCliClient");
const {FallbackChatClient}=require("./dist/chat/FallbackChatClient");
const {OpenAICompatibleClient}=require("./dist/chat/OpenAICompatibleClient");
const req={model:"opencode/mimo-v2.6-flash-free",messages:[{role:"user",content:"Balas: OK"}],maxTokens:20,temperature:0.8};
const oc=new OpenCodeCliClient({bin:"opencode",agent:"bertaut",timeoutMs:120000});
new FallbackChatClient(oc,new OpenAICompatibleClient("https://text.pollinations.ai/openai",""),"openai-fast")
  .complete(req).then(t=>console.log("FALLBACK="+t)).catch(e=>console.log("ERR="+e.name));
'
```

## Larangan: rotasi egress / proxy publik

Jangan memakai cara-cara berikut untuk mengejar kuota gratis OpenCode:

- rotasi registrasi WARP / `warp-cli` berulang
- pool WarpGate atau proxy berantai
- Tor, snowflake, obfs4, atau jembatan sejenis
- scan/pakai daftar proxy publik

Tidak ada yang menyelesaikan masalah, dan scan proxy publik **memicu abuse lock
Instabox** (egress blocklist) sehingga sandbox di-pause sampai berjam-jam. Jangan
diulang.

Yang benar: satu tunnel WARP + login akun OpenCode, lalu `BERTAUT_PROVIDER=opencode`.

## Keepalive Instabox (Cloudflare Worker)

Sandbox di-suspend kalau idle 30 menit dan dipause saat max-run free plan habis.
Keepalive berjalan sebagai Cloudflare Worker di luar mesin, bukan timer di dalam VPS.

- Machine: `m_agrdwb6b4chgrcf7wgwp22huzq` (`bertaut`, free plan).
- Worker: `bertaut-instabox-keepalive`, source `deploy/cloudflare/keepalive/`,
  cron `*/5 * * * *`, memakai package `instabox-24-hours`.
- Perilaku:
  - `running` → `wake` untuk mencatat aktivitas.
  - `suspended` karena idle → `wake`; suspended manual → `resume`.
  - `stopped`/`error` → `start`.
  - 10 menit sebelum max-run → `suspend` lalu `resume` (preemptive cycle) agar tidak
    masuk cooldown. Buffer diatur `MAX_RUN_BUFFER_MINUTES`, default 10.
- Secret Worker: `INSTABOX_API_KEY` (scope `machines:write`) dan `STATUS_TOKEN`
  (Bearer untuk `GET /status`). Tidak ada key di repo.
- Deploy:

```bash
cd deploy/cloudflare/keepalive
npm install
npx wrangler secret put INSTABOX_API_KEY
npx wrangler secret put STATUS_TOKEN
npx wrangler deploy
```

- Status endpoint: `https://bertaut-instabox-keepalive.<subdomain>.workers.dev/status`
  dengan header `Authorization: Bearer <STATUS_TOKEN>`.
- Bot membaca endpoint lewat `KEEPALIVE_STATUS_URL` + `KEEPALIVE_STATUS_TOKEN` di
  `.env` VPS (0600). `/info` menampilkan state mesin, max-run, auto-suspend, cooldown.
- Cek log: `npx wrangler tail bertaut-instabox-keepalive`.
- Free plan tetap punya jeda singkat (~4 detik) setiap ~2 jam saat cycle. Paid plan
  (`autoSuspendAfterSeconds=0`, `maxRunMinutes=-1`) menghapus pause sepenuhnya.
- Watchdog GitHub Actions dan timer VPS lama sudah dihapus; jangan dikembalikan.

## Keamanan

- `.env` dan backup berisi token; jangan commit, jangan share.
- Folder repo lokal ada di OneDrive; hati-hati sync.
- Deploy key read-only; jangan pakai key dengan akses tulis kalau tidak perlu.
