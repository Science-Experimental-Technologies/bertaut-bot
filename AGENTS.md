# AGENTS.md — BERTAUT Bot

Panduan untuk agent yang melanjutkan pekerjaan di repo ini. Ditulis supaya sesi baru
langsung paham konteks tanpa menggali ulang.

## Ringkasan

Bot Discord untuk komunitas BERTAUT. Dua peran:

- **Moderasi**: panel tiket (`ticket-panel`) dan verifikasi (`verification-panel`).
- **Pokowi**: persona chat Gen-Z di `#💬｜general` (`1520347001043157062`), dipanggil
  dengan prefix `Pokowi`, cooldown 10 detik.

Bot produksi jalan di VPS Instabox, **bukan** di PC lokal.

## Peta kode

| Path | Isi |
|---|---|
| `src/index.ts` | entrypoint, load config, start bot |
| `src/core/BertautBot.ts` | wiring semua service + registrasi command |
| `src/core/InteractionRouter.ts` | routing slash command + guard role |
| `src/chat/PokowiChatService.ts` | handler chat, typing indicator, `POKOWI_SYSTEM_PROMPT` |
| `src/chat/PokowiPrompt.ts` | susun `[system, ...history, trigger]`, clamp panjang |
| `src/chat/FallbackChatClient.ts` | rantai tier + statistik (`getStats`) |
| `src/chat/OpenCodeCliClient.ts` | spawn `opencode run --format json --agent pokowi` |
| `src/chat/OpenAICompatibleClient.ts` | HTTP OpenAI-compatible (Pollinations) |
| `src/commands/` | 6 slash command; semua dibungkus `staffOnly()` |
| `src/commands/CommandAccess.ts` | guard role Bertaut + `default_member_permissions` |
| `deploy/opencode/agent/pokowi.md` | agent OpenCode (tools semua `false`) |
| `setup.sh` | setup/repair VPS satu perintah |
| `DEPLOY.md` | panduan deploy, riwayat uji, catatan keamanan |

## Perintah

```bash
npm test           # tsx --test "src/**/*.test.ts"  (36 test)
npm run typecheck
npm run build
npm run dev        # tsx src/index.ts
```

`setup.sh` di VPS: `--check` (read-only), `--no-start`, `--force`, `--with-opencode`,
`--with-keepalive`.

## Provider Pokowi

Rantai fallback (`POKOWI_PROVIDER=opencode`):

1. `nvidia/stepfun-ai/step-5-preview` — OpenCode CLI + agent `pokowi`
2. `opencode/mimo-v2.6-flash-free` — kuota gratis per akun, reset harian
3. `pollinations/openai-fast` — 1 balasan / 45 detik per IP

Aturan yang sudah diukur, jangan diubah tanpa mengukur ulang:

- Model tier 1 dipilih karena **latency** (6-20 s). Model lebih besar (kimi, mistral,
  glm) 67-150 s dan sering timeout.
- `nemotron-3.5-lightning` pernah dipakai dan **mengarang kata**; jangan dikembalikan.
- `RateLimitError` (HTTP 402/429) di-ignore diam-diam; user tidak dikirimi error.
- Jangan menambah probe/health-check yang memanggil provider — kuota gratis terbatas
  per akun per hari.

## Persona Pokowi

Sumber kebenaran: `POKOWI_SYSTEM_PROMPT` di `src/chat/PokowiChatService.ts` **dan**
`deploy/opencode/agent/pokowi.md` (agent menambahkan frontmatter). Isi persona harus
sama di keduanya; test `src/chat/PokowiPersona.test.ts` menjaga marker suara dan
frontmatter, bukan kesamaan byte-per-byte.

Inti gaya: 1-2 kalimat, huruf kecil, tanpa titik akhir, tanpa markdown, pakai gw/lu,
maks 1 slang per kalimat, maks 2 emoji, hindari 😂/🤣. Bahasa ikut bahasa user.

Kalau mengubah persona, ubah **kedua** file lalu jalankan `npm test`.

## Deployment

- VPS: `ssh -p 2222 <user>@ssh.instabox.sh` (user & key tidak disimpan di repo)
- App: `/data/home/bertaut-bot`, `HOME=/data/home`, Node v22.23.3, OpenCode 2.4.2
- Service: `systemctl --user {status,restart} bertaut-bot.service` (enabled, `Linger=yes`)
- Env: `.env` (0600) di app dir; **jangan pernah mencetak isinya**
- Agent OpenCode disalin `setup.sh` ke `~/.config/opencode/agent/pokowi.md`; `--check`
  memperingatkan kalau berbeda dari repo

Deploy perubahan:

```bash
git push origin master
ssh ... 'cd /data/home/bertaut-bot && git pull --ff-only && bash setup.sh'
```

## Keepalive Instabox

Sandbox di-suspend kalau idle 30 menit. `instabox-keepalive` memperpanjang activity
lease tiap 180 s (TTL 300 s), terpasang di `/root/instabox-keepalive/` sebagai systemd
unit `instabox-keepalive`.

- **Jangan jalankan `instabox logout`** — mencabut key yang dipakai keepalive.
- Mesin punya batas max-run (~2 jam). **Rotasi di dalam mesin dimatikan**
  (`INSTABOX_CYCLE=0`): saat suspend proses ikut membeku, jadi rotasi internal tidak
  bisa resume dan pernah membuat mesin tidur 13 jam.
- Pengganti: watchdog eksternal di repo ini juga —
  `.github/workflows/instabox-watchdog.yml` + `scripts/instabox-watchdog.sh`
  (GitHub Actions, cron 30 menit). Resume kalau suspended; rotasi kalau sisa maxRun
  ≤ 35 menit. Secret `INSTABOX_API_KEY`, variable `INSTABOX_MACHINE_ID`.
  Cron 30 menit dipilih karena repo private (kuota 2.000 menit/bulan, job dibulatkan
  ke 1 menit); cron 5 menit akan 4× melebihi kuota.
- Status: `sudo sh /root/instabox-keepalive/keepalive.sh --status`

## Discord MCP

Harness agent punya MCP server `discord` (44 tool) untuk membaca dan mengubah server
tanpa perlu token manual. Gunakan untuk **verifikasi**, bukan untuk chat.

Contoh konfigurasinya ada di `deploy/opencode/mcp-discord.example.json`. Isi
placeholder `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID` lalu salin blok `mcp` ke
`opencode.json` project. Selama placeholder belum diisi, server tidak akan connect.
Jangan pernah commit token asli.

Guild: **BERTAUT** `1400099555391045715` (55 member).

Channel penting:

| Channel | ID |
|---|---|
| `#💬｜general` (Pokowi) | `1520347001043157062` |
| `#✅｜verification` | `1520346994470686801` |
| `#🎫｜support` | `1565414494627176629` |
| `#📜｜staff-logs` | `1576140581980217354` |
| `#📙｜rules` | `1520346970009501696` |
| `#😂｜memes` | `1575492083035148308` |
| `▸ bisik i` (voice) | `1520347110849908827` |

Role penting: **Bertaut** `1520346967874473995` (Administrator, akses command),
**Anggota** `1520346871787425792`, **Tamu** `1520346869681623100`,
**Mesin** `1520346949411278979`.

Tool yang sering dipakai: `list_guilds`, `list_channels`, `list_roles`, `list_members`,
`get_member`, `get_channel_messages`, `search_messages` (hanya 100 pesan terakhir —
Discord tidak memberi bot akses history penuh).

Aturan pakai:

- Default **read-only**. Jangan `send_message`, `add_reaction`, `send_dm`, atau ubah
  role/channel kecuali user memintanya secara eksplisit.
- Pesan yang dikirim lewat MCP terlihat oleh member sungguhan; jangan pakai untuk tes
  iseng.
- `▸ bisik i` `1520347110849908827` jangan disentuh.
- Setelah deploy, verifikasi lewat MCP: command terdaftar, panel ada, channel benar.

## Aturan keras

- Jangan pernah mencetak `.env`, token Discord, OAuth, atau API key.
- Hanya **satu** instance bot. Kalau service VPS aktif, jangan jalankan bot lokal.
- Pokowi hanya membalas di `#💬｜general` `1520347001043157062`; jangan sentuh
  `▸ bisik i` `1520347110849908827`.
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
