# Design — Refactor BERTAUT ke Sapphire (C2)

Tanggal: 2026-11-30
Status: menunggu approval
Pemilik: bayus

## 1. Intent

Bot BERTAUT sudah berjalan dan dipakai, tetapi struktur kodenya tumbuh dari
kebutuhan sesaat: satu class merakit semuanya, routing tombol berupa `switch`,
logika domain bercampur dengan Discord API dan teks UI. Permintaan:

> "Planning refactor kode agar: Modular + OOP + Struktur project professional +
> Gak semua from scratch (pakai beberapa dependecies) + Kode style konsisten +
> konsisten + SSOT + non-DRY code + Design bot yang modern."

Arti yang dipakai:

- **Modular**: fitur punya batas jelas; menambah fitur tidak mengedit file pusat.
- **OOP**: command, listener, precondition, handler sebagai class; service
  sebagai objek dengan dependency eksplisit.
- **Tidak from scratch**: command store, precondition, listener, plugin, dan
  logger memakai Sapphire, bukan buatan sendiri.
- **Konsisten + SSOT**: satu sumber untuk warna/emoji/format embed, satu sumber
  untuk customId, satu skema untuk env.
- **non-DRY** dibaca sebagai **DRY**: hapus duplikasi embed, pesan error,
  pemanggilan Discord, dan validasi env.
- **Design modern**: dua lapis — struktur kode dan tampilan (theme token, embed
  seragam, komponen tombol seragam).

## 2. Kondisi sekarang (fakta)

- Runtime dependency hanya `discord.js ^14.16.3` dan `dotenv ^16.4.5`.
- Tidak ada ESLint, Prettier, editorconfig, CI, atau Dockerfile.
- `BertautBot` adalah composition root sekaligus god object: membuat client,
  store, repo, service, view, panel, command; merakit rantai chat; memasang
  listener; menangani ready, registrasi slash command, panel, cleanup, shutdown.
- `InteractionRouter`: map nama command, guard role hardcoded untuk semua
  command, dan `switch (interaction.customId)` untuk 5 tombol.
- `TicketService` dan `PokowiChatService` mencampur domain, Discord API, teks UI,
  dan orkestrasi.
- Embed dan pesan error ditulis ulang di 6+ tempat; warna `0x5865f2` disalin
  manual; tidak ada helper bersama.
- `BotConfig` membaca seluruh env tanpa validasi skema; 9 role ID staff
  hardcoded.
- Logging `console.*` tersebar; `StaffLogger` hanya menulis ke channel Discord.
- Test `node:test` + `tsx`, 41 test lulus, helper fake ditulis per file.
- Deploy: `git pull --ff-only && bash setup.sh`, systemd user unit
  `bertaut-bot.service`, Node 22.23.3 di VPS.

## 3. Goals

1. Setiap fitur (chat, tickets, verification, system) punya folder dan batas
   tanggung jawab sendiri.
2. Slash command, tombol, listener, dan precondition terdaftar lewat Sapphire
   store; menambah satu tombol = menambah satu file, tanpa mengedit router.
3. Tampilan memakai satu theme + embed kit; tidak ada warna/emoji/footer
   literal di command atau service.
4. Env divalidasi sekali di boot dengan pesan error yang jelas.
5. Perilaku bot identik dengan sekarang (lihat checklist §9).
6. Lint, typecheck, test, dan build berjalan di CI pada setiap push.

## 4. Non-goals

- Tidak mengganti `discord.js`.
- Tidak pindah ke SQLite/Postgres; penyimpanan tetap JSON, tetapi di balik
  interface `Repository<T>`.
- Tidak menambah sharding, dashboard web, i18n, atau fitur bot baru.
- Tidak mengubah persona Pokowi, prefix, cooldown, channel, atau role.
- Tidak menyentuh konfigurasi Instabox/keepalive/watchdog.
- Tidak mengubah nama slash command yang dilihat user.

## 5. Anti-goals (kegagalan walau kode "rapi")

- Bot mati atau kehilangan perilaku saat migrasi.
- Dua instance bot berjalan bersamaan.
- Slash command bisa dipakai role selain Bertaut.
- Refactor berhenti setengah jalan dan meninggalkan dua arsitektur hidup
  berdampingan.
- Abstraksi yang tidak dipakai (layer untuk satu pemakai).

## 6. Constraints

- Node 22.23.3, TypeScript strict, target ES2022.
- Sapphire 5.5.1 mendukung CJS dan ESM (`dist/cjs` + `dist/esm`), Node >=18.
  **Tidak perlu migrasi ke ESM**; `tsconfig` tetap CommonJS.
- VPS: 8 GB RAM, Debian 13, service systemd user, HOME `/data/home`.
- Jangan mencetak token/`.env` ke log atau chat.
- Satu instance bot: hanya VPS.
- Deploy tetap lewat `setup.sh`; tidak menambah langkah manual baru.

## 7. Pendekatan yang dipertimbangkan

| # | Pendekatan | Trade-off | Keputusan |
|---|---|---|---|
| A | Harden in place: lint/format/CI, pecah god class, embed kit, zod config, pino, tanpa framework | Risiko paling kecil, tetapi struktur dan coupling inti tidak berubah; "modular" hanya sebagian | Ditolak |
| B | Modular monolith + DI container sendiri (`awilix`), tetap discord.js murni | Paling seimbang, tetapi container, registry command, dan registry tombol tetap buatan sendiri | Ditolak |
| C1 | NestJS + Necord | Modul, DI, guard, decorator bawaan; tetapi ±7 paket baru, decorator/reflection, debugging tidak langsung, test butuh bootstrap Nest | Ditolak |
| **C2** | **Sapphire 5.5.1 di atas discord.js** | **Command/precondition/listener/interaction handler/plugin store bawaan; CJS tetap; lebih ringan; service & repo tetap kita tata per fitur** | **Dipilih** |

Alasan C2: memenuhi "tidak from scratch" untuk bagian yang paling sering
ditulis ulang (command lifecycle, permission gate, routing interaksi, logger),
tanpa membawa seluruh NestJS. Modularitas dicapai dengan pemisahan fitur untuk
domain/service dan konvensi store Sapphire untuk pieces.

## 8. Arsitektur target

### 8.1 Stack

| Kebutuhan | Pilihan |
|---|---|
| Framework bot | `@sapphire/framework` 5.5.1 |
| Logger | Logger bawaan `@sapphire/framework` |
| Validasi env & data | `zod` |
| Discord API | `discord.js` 14 (tetap) |
| Env loader | `dotenv` (tetap) |
| Test | `node:test` + `tsx` (tetap; 41 test yang ada dipertahankan) |
| Lint/format | ESLint 9 flat config + `typescript-eslint`, Prettier, `.editorconfig` |
| CI | GitHub Actions: lint, typecheck, test, build |

Tidak menambah ORM, DI container, atau test runner baru. Sapphire store adalah
mekanisme registrasi; service dirakit eksplisit di satu tempat.

### 8.2 Struktur folder

```
src/
  index.ts                     # dotenv + createClient(config) + login
  client.ts                    # BertautClient extends SapphireClient; menyimpan services
  config/
    schema.ts                  # zod schema env (SSOT)
    config.ts                  # parseEnv() -> AppConfig bertipe
  shared/
    theme.ts                   # warna, emoji, footer, format waktu
    embed.kit.ts               # EmbedKit: base/success/warning/error/panel
    components.kit.ts          # tombol & row builder
    ids.ts                     # customId: konstanta + build/parse
    logger.ts                  # level logger + redaksi field sensitif
    reply.ts                   # replyEphemeral(), updateEphemeral()
  features/
    chat/
      pokowi.service.ts        # orkestrasi percakapan (tanpa event Discord)
      prompt.ts                # persona (SSOT; pindah dari PokowiPrompt)
      clients/openai-compatible.client.ts
      clients/opencode-cli.client.ts
      clients/opencode-env.ts  # allowlist env untuk child process OpenCode
      clients/fallback.client.ts
      clients/types.ts         # ChatCompletionClient, CompletionRequest, RateLimitError
    tickets/
      ticket.service.ts
      ticket.repository.ts     # TicketRepository + skema zod
      ticket.views.ts
      ticket.panel.manager.ts
    verification/
      verification.service.ts
      verification.views.ts
      verification.panel.manager.ts
    system/
      status.ts                # collectHostSnapshot, collectKeepaliveState, fetchWatchdogSnapshot
      info.embed.ts            # buildInfoEmbed
  core/
    panel.manager.ts           # abstract PanelManager (dipindah dari panels/)
    services.ts                # Services interface + createServices()
  commands/                    # store Sapphire (kanonik)
    ping.command.ts
    info.command.ts
    serverinfo.command.ts
    chatbot-status.command.ts
    ticket-panel.command.ts
    verification-panel.command.ts
  interaction-handlers/        # store Sapphire
    ticket-open.interaction.ts
    ticket-close.interaction.ts
    ticket-close-confirm.interaction.ts
    ticket-close-cancel.interaction.ts
    verify-start.interaction.ts
  listeners/
    ready.listener.ts          # sinkron panel + cleanup stale
  preconditions/
    staff-only.precondition.ts # role Bertaut
```

**Keputusan struktur**: pieces Sapphire (command, listener, precondition,
interaction handler) memakai folder kanonik di `src/`, karena store Sapphire
memuat path berdasarkan konvensi. Kode domain (service, repo, view, client)
dikelompokkan per fitur di `src/features/`. Ini menghindari registrasi path
kustom yang rapuh, sambil tetap modular secara domain.

### 8.3 Bootstrap dan lifecycle

`src/index.ts`:

1. `dotenv.config()`
2. `parseEnv(process.env)` — gagal cepat dengan daftar variabel yang salah.
3. `createServices(config)` — membuat client chat, repo, service, panel manager.
4. `new BertautClient({ config, services }).login(config.token)`.
5. Tangani `SIGINT`/`SIGTERM` → `client.destroy()` sekali, exit 0.

`BertautClient` menyimpan `config` dan `services` sebagai properti readonly.
Command/handler mengakses lewat `this.container.client as BertautClient`.
Tidak ada singleton global lain.

### 8.4 Command

Setiap command adalah class `extends Command`, dengan:

- `name`, `description`, `preconditions: ['StaffOnly']`.
- `registerApplicationCommands(registry)` → `registry.registerChatInputCommand(...)`,
  tetap memanggil `setDefaultMemberPermissions(PermissionFlagsBits.Administrator)`.
- `chatInputRun(interaction)` → `deferReply` bila perlu, panggil service, balas
  lewat EmbedKit.

Guard role terjadi di satu tempat (precondition), bukan di router. Precondition
menolak dengan pesan ephemeral yang sama seperti sekarang.

### 8.5 Interaction handler (tombol)

Satu file per `customId`, `extends InteractionHandler` dengan
`interactionHandlerType: InteractionHandlerTypes.Button`,
`parse()` mengembalikan payload bertipe, `run()` menjalankan aksi. CustomId
didefinisikan di `shared/ids.ts` dan dipakai baik oleh view maupun handler,
sehingga tidak ada string literal ganda.

### 8.6 Panel

`core/panel.manager.ts` mempertahankan perilaku sekarang: cari pesan lama dari
`PanelStateStore`, edit bila ada, kirim ulang bila hilang. Subclass hanya
menyediakan payload. `ready.listener.ts` memanggil `ensure()` untuk kedua panel
dan menjalankan cleanup tiket stale sekali per boot.

### 8.7 Service dan repository

- `TicketService`: membuka tiket, menutup tiket, cek staff, cleanup stale.
  Menerima `Guild`/`GuildMember` sebagai argumen; tidak menyimpan client global.
- `VerificationService`: perilaku verifikasi sekarang (tambah/cabut role). Tidak
  punya state sendiri dan **tidak** memakai repository; satu-satunya persistensi
  terkait verifikasi adalah `verification-panel.json` lewat `PanelStateStore`,
  karena yang disimpan hanya id pesan panel.
- `PokowiService`: cooldown, inFlight per channel, typing keepalive, pemanggilan
  rantai model, pemotongan 1900 karakter, pencatatan statistik. Menerima
  `sendMessage`/`editMessage` lewat dependency, bukan `Message` langsung.
- `Repository<T>`: `getAll`, `get`, `save`, `delete`; implementasi
  `JsonRepository<T>` memakai tulis atomik (`.tmp` + rename) dan memvalidasi
  data dengan zod saat baca. Data rusak → log error, mulai dari kosong, jangan
  crash.

### 8.8 Config (SSOT)

Satu skema zod di `config/schema.ts`:

- Wajib: `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`.
- Opsional dengan default: channel/role ID, prefix, model, provider, timeout,
  unit keepalive.
- Angka di-coerce dan dibatasi (mis. cooldown >= 0).
- `parseEnv` mengumpulkan semua error sekaligus dan melempar satu pesan ringkas
  tanpa mencetak nilai rahasia.

Tidak ada `process.env` di luar `config/`, dengan satu pengecualian yang
didokumentasikan: environment untuk **child process** `opencode` dibangun di
`features/chat/clients/opencode-env.ts`. Alasan: CLI itu butuh `HOME`/`XDG_*`/
`PATH` untuk menemukan auth dan konfigurasinya, dan meneruskan seluruh env akan
membocorkan token Discord ke proses pihak ketiga.

- Allowlist eksplisit: `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `TERM`,
  `LANG`, `LC_ALL`, `TZ`, `TMPDIR`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`,
  `XDG_CACHE_HOME`, `XDG_STATE_HOME`, `HTTPS_PROXY`, `HTTP_PROXY`, `ALL_PROXY`,
  `NO_PROXY`, `NODE_EXTRA_CA_CERTS`.
- Tidak pernah diteruskan: `DISCORD_*`, `POKOWI_*`, `GITHUB_TOKEN`,
  `INSTABOX_API_KEY`, `SSH_AUTH_SOCK`, dan variabel lain yang tidak ada di
  allowlist.
- Pengujian tier-1 di VPS menjadi bagian gate fase 3, supaya allowlist yang
  kurang satu variabel tidak lolos diam-diam.

### 8.9 Tampilan (design modern)

`shared/theme.ts`:

- `colors`: `primary 0x5865F2`, `success 0x57F287`, `warning 0xFEE75C`,
  `danger 0xED4245`, `muted 0x95A5A6`.
- `emoji`: satu set untuk ticket, verifikasi, info, status.
- `footer(text)`, `timestamp()`.

`shared/embed.kit.ts`: `base()`, `success()`, `warning()`, `error()`, `panel()`,
`fields()`; semua command dan view memakai ini. Efeknya: judul, warna, footer,
dan format field konsisten, dan perubahan tema cukup di satu file.

`shared/reply.ts`: `replyEphemeral(interaction, message)`,
`updateEphemeral(interaction, message)` untuk menghapus pola berulang
`reply({ content, flags: Ephemeral })` vs `update({ content, embeds: [], components: [] })`.

### 8.10 Logging dan error

- `shared/logger.ts` memetakan `LOG_LEVEL` ke logger bawaan
  `@sapphire/framework`; level dari env
  (`LOG_LEVEL`, default `info`).
- Log terstruktur: `logger.info({ feature, action, ... })`; tidak ada
  `console.*` di kode produksi.
- Listener `chatInputCommandError` dan `interactionHandlerError` mencatat error
  ke logger dan ke `StaffLogger`, lalu membalas pesan generik yang sama dengan
  sekarang. Tidak ada stack trace ke user.

## 9. Checklist parity (harus tetap sama)

- 6 slash command: `/ping`, `/info`, `/serverinfo`, `/chatbot-status`,
  `/ticket-panel`, `/verification-panel`; hanya role Bertaut.
- Panel ticket dan verification: post/edit, tidak menggandakan pesan.
- Alur ticket: buka → channel `ticket-<user>-N` → konfirmasi tutup → hapus
  setelah 5 detik; cleanup tiket stale.
- Alur verifikasi: tombol verifikasi memberi role yang benar.
- Pokowi: hanya `#💬｜general` `1520347001043157062`, prefix `Pokowi`,
  cooldown 10 detik, typing keepalive 8 detik, fallback tier
  `nvidia/stepfun-ai/step-5-preview` → `opencode/mimo-v2.6-flash-free` →
  `openai-fast`, potong 1900 karakter, fallback saat pesan trigger terhapus.
- `/info`: 12 field dan sumber data yang sama (host, keepalive, watchdog, chat).
- `▸ bisik i` tidak disentuh.

## 10. Fase migrasi (setiap fase bisa di-deploy)

| Fase | Isi | Gate |
|---|---|---|
| 0 | Tooling: ESLint, Prettier, editorconfig, CI; `config/schema.ts` + `parseEnv`; `theme.ts`, `ids.ts`, `reply.ts`; flag `--ref` di `setup.sh`; tag `pre-refactor`; tidak mengubah perilaku | lint/typecheck/test/build hijau; bot tetap jalan; `bash setup.sh --ref pre-refactor` terbukti bisa checkout |
| 1 | Bootstrap Sapphire: `client.ts`, `index.ts`, precondition `StaffOnly`; migrasi 4 command sederhana (ping, info, serverinfo, chatbot-status) | 6 command terdaftar; `/info` identik; tidak ada command ganda |
| 2 | Panel sebagai listener; interaction handler untuk 5 tombol; hapus `InteractionRouter` | panel tidak dobel; tombol ticket & verifikasi berfungsi |
| 3 | Pecah `TicketService`, `VerificationService`, `PokowiChatService` ke fitur; `TicketRepository` + zod; `opencode-env.ts` (allowlist env child process); logger terstruktur | alur ticket, verifikasi, dan chat lulus uji manual; tier-1 Pokowi (OpenCode) terbukti jalan di VPS |
| 4 | Hapus file lama (`src/core/BertautBot.ts`, `src/panels/*`, `src/ui/*`, `src/commands/CommandAccess.ts`); `verification.repository.ts` tidak pernah dibuat; update `AGENTS.md` + `DEPLOY.md` | `src` bersih, 95 test lulus, deploy sukses |

Setiap fase = satu commit terpisah, dengan pesan `refactor(phase-N): ...`.
Bot tetap satu instance; deploy hanya setelah gate fase hijau.

## 11. Verifikasi

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- Smoke di VPS setelah deploy: log login, 6 command terdaftar, precondition
  menolak akun non-Bertaut, panel tidak dobel, tombol ticket/verifikasi,
  satu percakapan Pokowi, `/info` 12 field.
- Cek `systemctl --user status bertaut-bot` dan tidak ada proses `node`
  duplikat.

## 12. Rollback

- Sebelum fase 0: buat dan push tag `pre-refactor` ke `origin`.
- Fase 0 menambah flag `--ref <git-ref>` di `setup.sh`. Default tetap `master`
  (perilaku sekarang tidak berubah). Untuk ref lain, `ensure_repo` menjalankan
  `git fetch --tags --force origin` lalu `git checkout --detach <ref>` tanpa
  `git pull`, sehingga checkout tidak dibatalkan.
- Rollback normal: `bash setup.sh --ref pre-refactor` di VPS, lalu cek log.
- Rollback darurat bila tag tidak bisa dipakai: revert commit fase di `master`,
  push, lalu deploy normal (`bash setup.sh`).
- Tidak ada migrasi data yang tidak bisa dibalik; format JSON dipertahankan.

## 13. Yang diserahkan ke builder

- Nama persis file dan pembagian helper di `shared/`.
- Cara `createServices()` merakit dependency (urutan dan bentuk objek).
- Strategi test untuk service (fake Discord object vs fungsi murni).
- Detail `InteractionHandler.parse()` per tombol.
- Konfigurasi ESLint (rules) dan Prettier (print width, single quote).
- Apakah `StaffLogger` tetap class terpisah atau menjadi adapter logger.
- Pemilihan nama event Sapphire yang dipakai untuk error listener.

## 14. Keputusan yang saya ambil (bisa dikoreksi saat review)

1. **Tetap CommonJS.** Sapphire 5.5.1 menyediakan build CJS; tidak perlu
   menambah kompleksitas ESM ke seluruh proyek.
2. **Tetap `node:test`.** 41 test sudah ada dan berjalan; mengganti runner
   menambah risiko tanpa manfaat langsung.
3. **Pieces di folder kanonik, domain di `features/`.** Konvensi Sapphire
   mengurangi kode registrasi; pemisahan fitur tetap terjaga untuk service.
4. **JSON + zod, bukan database.** Ukuran server (55 member) tidak menuntut
   database; interface `Repository<T>` menjaga jalan keluar.
5. **Tidak memakai DI container.** Sapphire sudah menyediakan `container.client`;
   satu `createServices()` eksplisit lebih mudah dibaca daripada container
   reflektif.
6. **Rollback lewat flag `--ref`, bukan checkout manual.** `setup.sh` selalu
   memaksa `master`, jadi `git checkout pre-refactor && bash setup.sh` akan
   membatalkan dirinya sendiri. Tag `pre-refactor` + `--ref` membuat prosedur
   rollback benar-benar bisa dijalankan.
7. **`verification.repository.ts` dibatalkan.** Verifikasi tidak punya state;
   menambah repository kosong melanggar anti-goal "layer tanpa pemakai".
   `verification-panel.json` tetap ada karena menyimpan id pesan panel.
8. **Env child process OpenCode memakai allowlist.** Meneruskan `process.env`
   memberi CLI pihak ketiga akses ke token Discord, API key Instabox, dan
   `GITHUB_TOKEN`. Allowlist di `opencode-env.ts` menutup itu; risiko tier-1
   patah dimitigasi dengan uji nyata di VPS pada gate fase 3.
