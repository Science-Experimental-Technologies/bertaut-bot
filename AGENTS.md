# AGENTS.md — BERTAUT Bot

Panduan untuk agent yang melanjutkan pekerjaan di repo ini. Ditulis supaya sesi baru
langsung paham konteks tanpa menggali ulang.

## Ringkasan

Bot Discord untuk komunitas **BERTAUT**. Codebase BERTAUT/Riski dengan fitur moderasi
dan infrastruktur baru. Dua peran:

- **Moderasi**: panel tiket (`ticket-panel`), verifikasi (`verification-panel`), welcome,
  goodbye, auto-Guest, invite tracker, dan channel `Members: <jumlah>` yang terkunci.
- **Riski**: persona chat Gen-Z di `#general` (`1520347001043157062`), dipanggil dengan
  `Riski`, `@Riski`, atau mention `<@botId>` **di awal pesan**, atau dengan me-reply
  pesan Riski; cooldown 10 detik per user.

Bot produksi jalan di VPS Instabox, **bukan** di PC lokal.

## Peta kode

| Path | Isi |
|---|---|
| `src/index.ts` | entrypoint: dotenv, config, login, graceful shutdown |
| `src/client.ts` | `BertautClient` (Sapphire) + `currentClient()` |
| `src/core/services.ts` | composition root: repo, service, panel, chat client |
| `src/core/panel.manager.ts` | abstract panel `ensure()` (edit/send/force) |
| `src/features/tickets/` | service, repo zod, views, panel manager |
| `src/features/verification/` | service, views, panel manager |
| `src/features/welcome/` | welcome service/views + invite tracker |
| `src/features/member-count/` | voice channel `Members: <jumlah>` (rename dibatasi cooldown) |
| `src/features/chat/` | Riski service, prompt/persona, logic, status embed |
| `src/features/chat/clients/` | OpenCode CLI, OpenAI-compatible, fallback chain, env allowlist |
| `src/features/voice/` | stay-vc store/service/connector: bot menetap di VC agar timer ruang tidak reset |
| `src/features/spotify/` | pemutar lagu (yt-dlp/librespot), panel player, status VC "sedang diputar" |
| `src/features/system/` | embed ping, server-info, info, presence uptime host |
| `src/commands/` | 9 slash command Sapphire, semua `StaffOnly` dan hanya bisa dipakai di kategori Staff |
| `src/interaction-handlers/` | 5 tombol tiket/verifikasi (base class + registry di `src/core/`) |
| `src/listeners/` | ready, messageCreate (Riski), guildMemberAdd/Remove (welcome/goodbye/member count), inviteCreate/Delete, channelDelete (tiket), denied, error |
| `src/shared/` | theme, ids, embed/component kit, reply, staff logger, access |
| `deploy/opencode/agent/bertaut.md` | agent OpenCode (tools semua `false`) |
| `assets/riski.png` | avatar Discord bot (kucing putih, foto terbaru) |
| `deploy/instabox/` | `fetchs.sh` auto-update + unit systemd + test harness |
| `setup.sh` | setup/repair VPS satu perintah |
| `DEPLOY.md` | panduan deploy, riwayat uji, catatan keamanan |

## Perintah

```bash
npm test                 # tsx --test "src/**/*.test.ts"  (223 test)
npm run test:integration # tsx --test "src/**/*.itest.ts" (5 test, spawn OpenCode fixture)
npm run typecheck
npm run build
npm run lint
npm run format:check
bash deploy/instabox/fetchs.test.sh  # test auto-update (temp repo + fake setup/systemctl)
npm run dev        # tsx src/index.ts
```

## Config dan env

- `src/config/schema.ts` satu-satunya pembaca `process.env`: zod, gagal cepat dengan
  daftar nama variabel, tidak pernah mencetak nilai.
- `COMMAND_CATEGORY_ID` (default kategori Staff `1543501888622829649`) membatasi semua
  command `StaffOnly`; command di luar kategori itu ditolak secara ephemeral.
- Child OpenCode hanya menerima allowlist dari
  `src/features/chat/clients/opencode-env.ts`, bukan seluruh env; token Discord dan
  API key tidak ikut ke proses anak.
- Tidak ada `console.*` di `src/` (aturan lint `no-console: error`); log lewat
  `container.logger` atau `StaffLogger`.

`setup.sh` di VPS: `--check` (read-only), `--no-start`, `--force`, `--with-opencode`,
`--with-keepalive`.

## Provider Riski

Rantai fallback (`BERTAUT_PROVIDER=opencode`):

1. `nvidia/stepfun-ai/step-5-preview` — OpenCode CLI + agent `bertaut`
2. `opencode/mimo-v2.6-flash-free` — kuota gratis per akun, reset harian
3. `pollinations/openai-fast` — 1 balasan / 45 detik per IP

Aturan yang sudah diukur, jangan diubah tanpa mengukur ulang:

- Model tier 1 dipilih karena **latency** (6-20 s). Model lebih besar (kimi, mistral,
  glm) 67-150 s dan sering timeout.
- `nemotron-3.5-lightning` pernah dipakai dan **mengarang kata**; jangan dikembalikan.
- `RateLimitError` (HTTP 402/429) di-ignore diam-diam; user tidak dikirimi error.
- Jangan menambah probe/health-check yang memanggil provider — kuota gratis terbatas
  per akun per hari.

## Persona Riski

Sumber kebenaran: `BERTAUT_SYSTEM_PROMPT` di `src/features/chat/bertaut.prompt.ts` **dan**
`deploy/opencode/agent/bertaut.md` (agent menambahkan frontmatter). Isi persona harus
sama di keduanya; test `src/features/chat/bertaut.persona.test.ts` menjaga marker suara
dan frontmatter, bukan kesamaan byte-per-byte.

Inti gaya: 1-2 kalimat, huruf kecil, tanpa titik akhir, tanpa markdown, pakai gw/lu,
maks 1 slang per kalimat, jarang emoji (boleh nol), hindari 😂/🤣. Bahasa ikut bahasa user.
Riski adalah **cowok biasa** di server, bukan asisten/CS: tidak mengklaim 100% manusia
dan tidak langsung memperkenalkan diri sebagai bot.

Watak: **santai dan dingin**, nada datar, tidak caper (tidak pamer, tidak nyari
perhatian, tidak nge-flex ilmu), dan selalu nyambung dengan konteks obrolan. Dia
membenci pola pikir Dunning-Kruger: orang yang paling yakin biasanya paling cetek, dan
itu dibalas satu kalimat kering, bukan ceramah. Bio-nya `kruger is right`.

Prompt memakai seluruh history channel sebagai transcript Discord, tetapi hanya membalas
pesan terakhir lawan bicara saat ini; topik user lain cuma background. Reply ke pesan
Riski membawa pesan yang di-reply sebagai konteks.

Kalau mengubah persona, ubah **kedua** file lalu jalankan `npm test`.

## Deployment

- VPS: `ssh -p 2222 <user>@ssh.instabox.sh` (user & key tidak disimpan di repo)
- Machine: `m_agrdwb6b4chgrcf7wgwp22huzq` (`bertaut`, free plan)
- App: `/data/home/bertaut-bot`, `HOME=/data/home`, Node v22.23.3, OpenCode 2.4.2
- Service: `systemctl --user {status,restart} bertaut-bot.service` (enabled, `Linger=yes`)
- Env: `.env` (0600) di app dir; **jangan pernah mencetak isinya**
- Agent OpenCode disalin `setup.sh` ke `~/.config/opencode/agent/bertaut.md`; `--check`
  memperingatkan kalau berbeda dari repo

Deploy perubahan:

```bash
git push origin master
ssh ... 'cd /data/home/bertaut-bot && git pull --ff-only && bash setup.sh'
```

Auto-update: `./setup.sh --with-autoupdate` memasang `bertaut-update.timer` yang
mengecek `origin/master` tiap 5 menit dan menjalankan `setup.sh` hanya kalau commit
berubah. State di `~/.config/bertaut-bot`; pause dengan `autoupdate.disabled`, cek
dengan `./setup.sh --check` atau `journalctl --user -u bertaut-update.service`.

## Keepalive Instabox

Sandbox di-suspend kalau idle 30 menit dan dipause saat max-run free plan habis.
Keepalive sekarang berjalan sebagai Cloudflare Worker di luar mesin:

- Worker `bertaut-instabox-keepalive`, cron `*/5 * * * *`, source di
  `deploy/cloudflare/keepalive/`, memakai package `instabox-24-hours`.
- Worker melakukan `wake` saat mesin running (mencegah idle pause), `resume`/`start`
  saat mesin berhenti, dan **preemptive suspend+resume** 10 menit sebelum max-run
  (buffer `MAX_RUN_BUFFER_MINUTES=10`) supaya tidak masuk cooldown.
- Secret Worker: `INSTABOX_API_KEY` (scope `machines:write`) dan `STATUS_TOKEN`
  (Bearer untuk `GET /status`). Tidak ada key di repo.
- Bot membaca status Worker lewat `KEEPALIVE_STATUS_URL` + `KEEPALIVE_STATUS_TOKEN`
  di `.env` VPS; `/info` menampilkan state mesin, max-run, dan cooldown.
- Deploy Worker: `cd deploy/cloudflare/keepalive && npm install && npx wrangler deploy`.
- Free plan tetap punya jeda singkat (~4 detik) setiap ~2 jam saat cycle. Paid plan
  (`autoSuspendAfterSeconds=0`, `maxRunMinutes=-1`) menghapus pause sepenuhnya.
- Watchdog GitHub Actions dan timer VPS lama sudah dihapus.

## Status voice channel (lagu yang diputar)

Saat lagu mulai, bot menulis `🎵 Judul — Artis` ke status voice channel tempat ia
duduk, dan mengosongkannya saat playback berhenti. Judul/artis diambil dari iTunes
(waktu lookup cover), bukan label YouTube — labelnya bentuknya
`Artis - Judul (Official Video)`, jadi artis yang bakal tampil di depan. Hasil
iTunes hanya dipakai kalau lolos `metadataMatches()`; kalau tidak nyambung ke
kueri, status jatuh ke label YouTube apa adanya.

Discord membatasi edit channel (~2 per 10 menit), jadi `VoiceStatusSync`
(`src/features/spotify/spotify.voice-status.ts`) memakai antrean nilai-terbaru-menang
dengan interval aman; 429 diulang sesuai `retry_after`, error izin dibuang (tidak
diulang). Route-nya dipanggil manual (`PUT /channels/{id}/voice-status`) karena
discord.js 14.28 belum punya `VoiceChannel#setStatus`.

- `SPOTIFY_VC_STATUS` (default `true`) — matikan tanpa menghapus fitur lain.
- `SPOTIFY_VC_STATUS_INTERVAL_MS` (default `300000`) — jarak minimum antar edit.
- Syarat: bot butuh izin **Manage Channels** di channel VC tersebut.

## Discord MCP

Harness agent punya MCP server `discord` (44 tool) untuk membaca dan mengubah server
tanpa perlu token manual. Gunakan untuk **verifikasi**, bukan untuk chat.

Contoh konfigurasinya ada di `deploy/opencode/mcp-discord.example.json`. Isi
placeholder `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID` lalu salin blok `mcp` ke
`opencode.json` project. Selama placeholder belum diisi, server tidak akan connect.
Jangan pernah commit token asli.

Guild: **BERTAUT** `1400099555391045715`.

Channel penting:

| Channel | ID |
|---|---|
| `#💬｜general` (Riski) | `1520347001043157062` |
| `#✅｜verification` | `1520346994470686801` |
| `#🎫｜support` | `1565414494627176629` |
| `#📜｜staff-logs` | `1576140581980217354` |
| `#👋｜welcome` | `1520346987105615983` |
| `#📙｜rules` | `1520346970009501696` |
| Kategori `🎫 Support` | `1565414176523030578` |

Role penting: **Bertaut** `1520346967874473995` (Administrator, akses command),
**Moderator** `1520346966125711390`, **Anggota** `1520346871787425792`,
**Tamu** `1520346869681623100`, **Mesin** `1520346949411278979`,
role bot `1575935105522860206`.

Tool yang sering dipakai: `list_guilds`, `list_channels`, `list_roles`, `list_members`,
`get_member`, `get_channel_messages`, `search_messages` (hanya 100 pesan terakhir —
Discord tidak memberi bot akses history penuh).

Aturan pakai:

- Default **read-only**. Jangan `send_message`, `add_reaction`, `send_dm`, atau ubah
  role/channel kecuali user memintanya secara eksplisit.
- Pesan yang dikirim lewat MCP terlihat oleh member sungguhan; jangan pakai untuk tes
  iseng.
- Voice `▸ bisik i` `1520347110849908827` jangan disentuh tanpa alasan jelas.
- Setelah deploy, verifikasi lewat MCP: command terdaftar, panel ada, channel benar.

## Aturan keras

- Jangan pernah mencetak `.env`, token Discord, OAuth, atau API key.
- Hanya **satu** instance bot. Kalau service VPS aktif, jangan jalankan bot lokal.
- Riski hanya membalas di `#💬｜general` `1520347001043157062`.
- Slash command hanya untuk role **Bertaut** `1520346967874473995` (runtime guard).
- **Jangan** memakai rotasi WARP, WarpGate, Tor, atau scan proxy publik dari sandbox
  ini — memicu abuse lock Instabox dan mematikan VPS berjam-jam.
- Jangan commit `.env`, `data/` runtime, atau credential OpenCode.

## Konvensi kerja

- TDD: test dulu, lihat gagal, baru implementasi. Jalankan suite penuh sebelum klaim
  selesai.
- Mesin lokal Windows + PowerShell. Untuk perintah remote: tulis script di
  `C:\Users\bayus\AppData\Local\Temp\opencode\`, `scp`, lalu
  `sed -i "s/\r$//"` sebelum `bash`. Python/grep inline lewat PowerShell→SSH sering
  rusak karena quoting.
- Git Bash: `C:\Program Files\Git\bin\bash.exe`.
- Repo ada di OneDrive; jangan biarkan file besar/temporer ikut tersync.

## Cara cepat cek kondisi

```bash
ssh ... 'systemctl --user is-active bertaut-bot.service; opencode auth list; \
  journalctl --user -u bertaut-bot.service -n 20 --no-pager'
```

`/chatbot-status` di Discord menampilkan status runtime, rantai model, tier terakhir,
dan hitungan balasan/error/rate-limit.
