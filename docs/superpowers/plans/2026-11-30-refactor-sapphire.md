# Refactor Sapphire Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pindahkan bot BERTAUT ke Sapphire 5.5.1 dengan modul per-fitur, config tervalidasi, tampilan dan ID terpusat, serta test yang menjaga perilaku yang sudah ada.

**Architecture:** Sapphire menangani bootstrap, command store, interaction handler, precondition, dan lifecycle. Domain tetap dipisah per fitur di `src/features/`; `BertautClient` menyimpan `config` dan `services`, dan `createServices()` merakit dependency secara eksplisit tanpa container. Tampilan memakai satu theme + embed kit; env divalidasi zod sekali di `config/`.

**Tech Stack:** TypeScript 5.7 (CommonJS, ES2022, strict), discord.js 14, @sapphire/framework 5.5.1, zod, dotenv, node:test + tsx, ESLint 9 flat + typescript-eslint, Prettier.

**Spec:** `docs/superpowers/specs/2026-11-30-refactor-design.md`

## Global Constraints

- Satu instance bot saja; jangan pernah menjalankan dua proses terhadap token yang sama.
- Jangan mencetak `.env`, token Discord, API key, atau isi `credentials.json`. Pesan error config hanya menyebut nama variabel.
- `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID` wajib; variabel lain memakai default yang disalin dari `src/config/BotConfig.ts` saat ini.
- Tambahan baru hanya `LOG_LEVEL` (opsional, default `info`); field config lain tetap 34 seperti sekarang.
- Slash command hanya untuk role Bertaut `1520346967874473995`; tidak ada command publik baru.
- Pokowi hanya membalas di channel `1520347001043157062` dengan prefix `Pokowi`, cooldown 10.000 ms, potong balasan 1.900 karakter.
- Channel `▸ bisik i` `1520347110849908827` tidak boleh disentuh oleh kode, test, atau migrasi.
- Tidak ada `process.env` di luar `src/config/` kecuali `src/features/chat/clients/opencode-env.ts` (allowlist child process).
- Tidak ada `console.*` di `src/` setelah fase 4; logging lewat `container.logger` atau `StaffLogger`.
- Modul tetap CommonJS; jangan menambah `"type": "module"`.
- Setiap fase satu commit `refactor(phase-N): ...`; gate fase harus hijau sebelum deploy.
- Format JSON di `data/` tidak berubah (`tickets.json` tetap `Record<userId, TicketRecord>`, `*-panel.json` tetap `{channelId,messageId}`).
- Perintah test satu file: `npx tsx --test src/path/file.test.ts`.

## Review Focus

- Env salah atau tidak lengkap (token kosong, angka bukan angka) harus berhenti dengan daftar variabel yang salah, tanpa membocorkan nilai. Test di Task 2.
- Discord API gagal saat panel/ensure atau buka tiket harus menghasilkan pesan ramah dan bot tetap hidup, tanpa panel ganda. Test di Task 9 dan Task 14.
- File JSON rusak/terpotong harus mulai kosong dengan log error, bukan crash atau menimpa diam-diam. Test di Task 13.
- Guard role harus menolak member tanpa role Bertaut, termasuk interaksi dari DM yang tidak punya `member`. Test di Task 6 dan Task 7.
- Tier pertama Pokowi kena rate limit harus jatuh ke tier berikutnya; pesan pemicu terhapus di tengah generasi harus tetap dibalas. Test di Task 16 dan Task 17.

---

### Task 1: Tooling baseline

**Files:**
- Modify: `package.json`
- Create: `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: tidak ada.
- Produces: script `lint`, `format`, `format:check`; CI yang menjalankan lint, typecheck, test, build.

- [ ] **Step 1: Pasang dependency dan script**

```bash
npm i -D eslint@^9 typescript-eslint@^8 prettier@^3
```

Tambahkan ke `package.json`:

```json
"lint": "eslint .",
"format": "prettier --write .",
"format:check": "prettier --check ."
```

- [ ] **Step 2: Tulis konfigurasi**

`eslint.config.mjs` memakai `typescript-eslint` recommended, `ignores: ['dist/**', 'node_modules/**', 'coverage/**']`, dan `rules: { 'no-console': 'warn' }` (dinaikkan ke `error` di Task 19). `.prettierrc.json`: `{"singleQuote": true,"trailingComma":"all","printWidth":100}`. `.prettierignore`: `dist`, `node_modules`, `data`, `*.md`. `.editorconfig`: `root=true`, `charset=utf-8`, `end_of_line=lf`, `indent_size=2`, `insert_final_newline=true`.

- [ ] **Step 3: Jalankan dan perbaiki**

Run: `npm run lint`
Expected: 0 error (warning `no-console` boleh).

Run: `npm run format` lalu `npm run format:check`
Expected: PASS.

- [ ] **Step 4: Tambah CI dan commit**

`.github/workflows/ci.yml`: trigger `push` dan `pull_request` ke `master`, Node 22, `npm ci`, lalu `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

```bash
git add package.json package-lock.json eslint.config.mjs .prettierrc.json .prettierignore .editorconfig .github/workflows/ci.yml
git commit -m "refactor(phase-0): add lint, format, and CI"
```

### Task 2: Config schema dengan zod

**Files:**
- Create: `src/config/schema.ts`, `src/config/schema.test.ts`
- Modify: `src/config/BotConfig.ts`

**Interfaces:**
- Consumes: `process.env`.
- Produces: `parseEnv(source: NodeJS.ProcessEnv): AppConfig`; `class ConfigError extends Error { readonly issues: string[] }`; `BotConfig` dengan 34 field lama + `logLevel: string`.

- [ ] **Step 1: Tulis test yang gagal**

`src/config/schema.test.ts`:

```ts
test('menolak env tanpa token tanpa mencetak nilainya', () => {
  assert.throws(
    () => parseEnv({ CLIENT_ID: '1', GUILD_ID: '2', DISCORD_TOKEN: 'super-secret-token' }),
    (error: unknown) => {
      assert.ok(error instanceof ConfigError);
      assert.match(error.issues.join(' '), /GUILD_ID|DISCORD_TOKEN/);
      assert.doesNotMatch(error.message, /super-secret-token/);
      return true;
    },
  );
});

test('mengisi default dan melakukan coerce angka', () => {
  const config = parseEnv({ DISCORD_TOKEN: 't', CLIENT_ID: '1', GUILD_ID: '2', POKOWI_COOLDOWN_MS: '5000' });
  assert.equal(config.pokowiCooldownMs, 5000);
  assert.equal(config.commandRoleId, '1520346967874473995');
  assert.equal(config.staffRoleIds.length, 9);
});

test('angka tidak valid dilaporkan sebagai issue', () => {
  const error = assert.throws(() =>
    parseEnv({ DISCORD_TOKEN: 't', CLIENT_ID: '1', GUILD_ID: '2', POKOWI_COOLDOWN_MS: 'abc' }),
  ) as ConfigError;
  assert.match(error.issues.join(' '), /POKOWI_COOLDOWN_MS/);
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/config/schema.test.ts`
Expected: FAIL karena `parseEnv` belum ada.

- [ ] **Step 3: Implementasi**

`src/config/schema.ts` memakai `z.object`; `safeParse`; setiap issue diformat `"KEY: alasan"` (hanya `path` dan `message`, tidak pernah `input`). `parseEnv` melempar `ConfigError` berisi semua issue sekaligus. Salin seluruh key dan default dari `src/config/BotConfig.ts` sekarang (34 field, termasuk 9 staff role id dan 2 ping role id), lalu tambah `LOG_LEVEL` opsional dengan default `info`. `BotConfig` menjadi pembungkus tipis: constructor `(env: NodeJS.ProcessEnv = process.env)` memanggil `parseEnv` dan menyalin nilai ke field readonly yang sudah ada + `logLevel`.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/config/schema.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/config
git commit -m "refactor(phase-0): validate environment with zod"
```

### Task 3: Primitif tampilan dan ID

**Files:**
- Create: `src/shared/theme.ts`, `src/shared/ids.ts`, `src/shared/embed.kit.ts`, `src/shared/components.kit.ts`, `src/shared/reply.ts`
- Test: `src/shared/embed.kit.test.ts`, `src/shared/ids.test.ts`, `src/shared/reply.test.ts`, `src/shared/components.kit.test.ts`

**Interfaces:**
- Consumes: `discord.js`.
- Produces: `colors`, `FOOTER`; `ids`; `embed(tone,title,description?)`, `fieldsEmbed(tone,title,fields,description?)`; `button(spec)`, `row(...items)`; `replyEphemeral`, `updateEphemeral`, `editReply`.

- [ ] **Step 1: Tulis test yang gagal**

`ids.test.ts`: kelima nilai persis `ticket_open`, `verify_start`, `ticket_close`, `ticket_close_confirm`, `ticket_close_cancel`.

`embed.kit.test.ts`: `embed('success','Judul')` menghasilkan warna `0x57f287`, footer `BERTAUT`, timestamp terisi; `fieldsEmbed` mempertahankan urutan field.

`reply.test.ts`: fake interaction `{ reply: spy, update: spy }`; `replyEphemeral` memanggil `reply({ content, flags: MessageFlags.Ephemeral })`; `updateEphemeral` memanggil `update({ content, embeds: [], components: [] })`.

`components.kit.test.ts`: `button({ id: 'ticket_open', label: 'Buka', style: ButtonStyle.Primary })` menghasilkan `customId` `ticket_open`; `row(a, b)` menghasilkan satu row berisi dua komponen.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/shared/ids.test.ts src/shared/embed.kit.test.ts src/shared/reply.test.ts`
Expected: FAIL modul belum ada.

- [ ] **Step 3: Implementasi**

`theme.ts`: `colors = { primary: 0x5865f2, success: 0x57f287, warning: 0xfee75c, danger: 0xed4245, muted: 0x95a5a6 }`, `FOOTER = 'BERTAUT'`. `ids.ts`: objek `as const` + `export type CustomId = (typeof ids)[keyof typeof ids]`. `embed.kit.ts`: satu fungsi `baseEmbed` privat yang menangani color/footer/timestamp. `components.kit.ts`: `button({ id, label, style, emoji?, disabled? })` mengembalikan `ButtonBuilder`; `row(...items: ButtonBuilder[])` mengembalikan `ActionRowBuilder<ButtonBuilder>`. `reply.ts` memakai `MessageFlags.Ephemeral` dari discord.js.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/shared` lalu `npm run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared
git commit -m "refactor(phase-0): add shared theme, ids, embed kit, and reply helpers"
```

### Task 4: Flag `--ref` di setup.sh dan tag rollback

**Files:**
- Modify: `setup.sh` (blok parsing argumen di bagian atas; `ensure_repo()` baris 232-260), `DEPLOY.md` (bagian deploy/rollback)

**Interfaces:**
- Consumes: argumen CLI `--ref <git-ref>`.
- Produces: `REF` default `master`; `bash setup.sh --ref pre-refactor` melakukan checkout detached tanpa pull; tag `pre-refactor` di origin.

- [ ] **Step 1: Tambah parsing dan usage**

Tambahkan `REF="$BRANCH"` di dekat variabel lain, cabang `--ref) REF="${2:?--ref butuh nilai}"; shift 2 ;;`, dan baris usage `--ref <ref>   Deploy ref tertentu (default: master; contoh: pre-refactor)`.

- [ ] **Step 2: Ubah `ensure_repo`**

Jika `REF` sama dengan `BRANCH`, jalankan alur lama (fetch → checkout → pull). Jika berbeda: `git -C "$APP_DIR" fetch --tags --force origin` lalu `git -C "$APP_DIR" checkout --detach "$REF"`; jangan `git pull`. Untuk clone baru dengan ref non-branch, `git clone` biasa lalu `checkout --detach`.

- [ ] **Step 3: Verifikasi sintaks dan bantuan**

Run: `bash -n setup.sh`
Expected: tidak ada output.

Run: `bash setup.sh --help` (atau `-h`)
Expected: usage memuat `--ref`.

- [ ] **Step 4: Buat tag dan uji drill di VPS**

```bash
git tag -a pre-refactor -m "state before Sapphire refactor"
git push origin pre-refactor
```

Di VPS: `cd /data/home/bertaut-bot && bash setup.sh --ref pre-refactor`. Saat ini `master` dan tag menunjuk commit yang sama, jadi ini deploy no-op yang membuktikan jalur checkout berfungsi. Gate: service `active`, bot login, tidak ada proses ganda.

- [ ] **Step 5: Dokumentasi dan commit**

`DEPLOY.md`: tambah rollback `bash setup.sh --ref pre-refactor` dan peringatan bahwa checkout manual dibatalkan oleh `pull`.

```bash
git add setup.sh DEPLOY.md
git commit -m "refactor(phase-0): support deploying a specific ref for rollback"
```

### Task 5: Bootstrap Sapphire

**Files:**
- Create: `src/client.ts`, `src/client.test.ts`, `src/core/services.ts`
- Modify: `src/index.ts`, `package.json`

**Interfaces:**
- Consumes: `BotConfig` (Task 2), class lama `TicketService`, `VerificationService`, `PokowiChatService`, `StaffLogger`.
- Produces: `buildClientOptions(config: BotConfig): SapphireClientOptions`; `interface Services { tickets: TicketService; verification: VerificationService; pokowi: PokowiChatService; staffLogger: StaffLogger; panels: {} }`; `createServices(config: BotConfig, client: Client): Services`; `class BertautClient extends SapphireClient { readonly config: BotConfig; readonly services: Services }`; augmentasi `declare module '@sapphire/framework' { interface Container { client: BertautClient } }`.

- [ ] **Step 1: Pasang dependency**

```bash
npm i @sapphire/framework@5.5.1
```

- [ ] **Step 2: Tulis test yang gagal**

`src/client.test.ts`:

```ts
test('intents mencakup guild, member, pesan, dan isi pesan', () => {
  const options = buildClientOptions(config);
  const intents = new IntentsBitField(options.intents);
  for (const intent of [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent]) {
    assert.ok(intents.has(intent));
  }
});

test('tidak memakai prefix teks dan menyalakan logger', () => {
  const options = buildClientOptions(config);
  assert.equal(options.defaultPrefix, undefined);
  assert.ok(options.logger);
});
```

- [ ] **Step 3: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/client.test.ts`
Expected: FAIL `buildClientOptions` belum ada.

- [ ] **Step 4: Implementasi**

`buildClientOptions` mengembalikan `{ intents: [...], logger: { level: resolveLogLevel(config.logLevel) }, loadDefaultErrorListeners: false }`. `BertautClient` meng-extend `SapphireClient`, menyimpan `config`, membuat `services = createServices(config, this)`, dan meneruskan options. `core/services.ts` menyalin blok konstruksi dari constructor `BertautBot` (tidak ada panggilan jaringan), dengan `panels: {}` dulu — panel diisi di Task 10. `src/index.ts` menjadi: `dotenv.config()`, `const config = new BotConfig()`, `const client = new BertautClient(config)`, `await client.login(config.token)`, lalu `SIGINT`/`SIGTERM` → `client.destroy()` sekali (guard boolean).

- [ ] **Step 5: Verifikasi**

Run: `npx tsx --test src/client.test.ts && npm run typecheck && npm run build`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/client.ts src/client.test.ts src/index.ts
git commit -m "refactor(phase-1): bootstrap Sapphire client"
```

### Task 6: Precondition StaffOnly

**Files:**
- Create: `src/shared/access.ts`, `src/shared/access.test.ts`, `src/preconditions/StaffOnly.ts`

**Interfaces:**
- Consumes: `ids`/`theme` tidak diperlukan.
- Produces: `hasStaffRole(roleIds: Iterable<string>, commandRoleId: string): boolean`; `STAFF_DENIED_MESSAGE`; precondition bernama `StaffOnly`.

- [ ] **Step 1: Tulis test yang gagal**

```ts
test('menerima hanya role Bertaut', () => {
  assert.equal(hasStaffRole(['1', '1520346967874473995'], '1520346967874473995'), true);
  assert.equal(hasStaffRole(['1'], '1520346967874473995'), false);
  assert.equal(hasStaffRole([], '1520346967874473995'), false);
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/shared/access.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

`src/preconditions/StaffOnly.ts`: `export class StaffOnly extends AllFlowsPrecondition`, `chatInputRun` mengambil `interaction.memberPermissions`/`interaction.member` dari cache; jika `member` null (DM) atau role tidak cocok → `this.error({ message: STAFF_DENIED_MESSAGE })`. `messageRun` dan `contextMenuRun` selalu `this.ok()` karena bot tidak memakai keduanya.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/shared/access.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Cek registrasi piece**

Jalankan bot lokal sebentar (`npm run dev` dengan `.env`), lalu di log pastikan `StaffOnly` muncul di store precondition. Jika tidak, samakan nama file dan kelas dengan konvensi Sapphire (basename file = nama piece).

- [ ] **Step 6: Commit**

```bash
git add src/shared/access.ts src/shared/access.test.ts src/preconditions/StaffOnly.ts
git commit -m "refactor(phase-1): add StaffOnly precondition"
```

### Task 7: Migrasi command `ping` dan `serverinfo`

**Files:**
- Create: `src/commands/ping.ts`, `src/commands/server-info.ts`, `src/features/system/ping.embed.ts`, `src/features/system/server-info.embed.ts`
- Test: `src/features/system/ping.embed.test.ts`, `src/features/system/server-info.embed.test.ts`

**Interfaces:**
- Consumes: `embed`/`fieldsEmbed`, `colors`, `SapphireCommand`.
- Produces: `buildPingEmbed(roundTripMs: number, wsPingMs: number): EmbedBuilder`; `buildServerInfoEmbed(info: GuildInfo): EmbedBuilder` dengan `GuildInfo { name, ownerId, memberCount, roleCount, channelCount, createdAt, iconUrl: string | null }`.

- [ ] **Step 1: Tulis test yang gagal**

`ping.embed.test.ts`: dua field bernama `Round-trip` dan `WebSocket`, nilai `123 ms`/`45 ms`, warna success.
`server-info.embed.test.ts`: judul `📊 Nama Guild`, field `Owner`, `Members`, `Roles`, `Channels`, `Created`; `iconUrl: null` tidak memanggil `setThumbnail`.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/features/system/*.embed.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Command: `export class Ping extends Command { constructor(context, options) { super(context, { ...options, name: 'ping', preconditions: ['StaffOnly'] }); } registerApplicationCommands(registry) { registry.registerChatInputCommand((b) => b.setName('ping').setDescription('Cek latency bot').setDefaultMemberPermissions(PermissionFlagsBits.Administrator)); } async chatInputRun(interaction) { ... } }`.

`ping` membalas `🏓 Pinging...`, hitung `Date.now()` sebelum/sesudah `editReply`. `server-info` mempertahankan guard guild: DM → `replyEphemeral('❌ Command ini hanya bisa dipakai di server.')`; sukses → embed.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/features/system && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/commands/ping.ts src/commands/server-info.ts src/features/system
git commit -m "refactor(phase-1): migrate ping and server-info commands"
```

### Task 8: Migrasi command `info` dan `chatbot-status`

**Files:**
- Create: `src/features/system/info.embed.ts` (pindahan `src/system/SystemStatus.ts`), `src/features/chat/status.embed.ts`
- Test: `src/features/system/info.embed.test.ts`, `src/features/chat/status.embed.test.ts`
- Modify: `src/system/SystemStatus.test.ts` → pindah ke `src/features/system/info.embed.test.ts`; `src/commands/InfoCommand.ts`, `src/commands/ChatbotStatusCommand.ts` tidak lagi dipakai (dihapus di Task 19)

**Interfaces:**
- Consumes: `embed`/`fieldsEmbed`, `collectHostSnapshot`, `collectKeepaliveState`, `fetchWatchdogSnapshot`.
- Produces: `buildInfoEmbed(input, now?)` (nama dan 12 field tidak berubah); `buildChatbotStatusEmbed(status: ChatbotStatusRuntime, now?): EmbedBuilder`.

- [ ] **Step 1: Tulis test yang gagal**

Pindahkan 5 test `SystemStatus` apa adanya dengan import baru. Tambah test `status.embed`: input tier aktif menampilkan nama model, `errors: 0`, `enabled: false` menampilkan `nonaktif`.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/features/system/info.embed.test.ts src/features/chat/status.embed.test.ts`
Expected: FAIL import belum ada.

- [ ] **Step 3: Implementasi**

Pindahkan file tanpa mengubah perilaku (12 field, warna sehat/kuning, footer). Command Sapphire `info` dan `chatbot-status` memakai `preconditions: ['StaffOnly']`, `deferReply()`, lalu `editReply({ embeds: [...] })`. Pertahankan `fetchWatchdogSnapshot` injectable agar test tetap tanpa jaringan.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/features && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/system src/features/chat/status.embed.ts src/features/chat/status.embed.test.ts src/commands/InfoCommand.ts src/commands/ChatbotStatusCommand.ts
git commit -m "refactor(phase-1): migrate info and chatbot-status commands"
```

### Task 9: Panel manager dan panel state

**Files:**
- Create: `src/core/panel.manager.ts`, `src/features/tickets/panel.state.ts`
- Test: `src/core/panel.manager.test.ts`, `src/features/tickets/panel.state.test.ts`
- Modify: `src/storage/PanelStateStore.ts` (pindah ke `features/tickets/panel.state.ts`, lalu dihapus di Task 19)

**Interfaces:**
- Consumes: `discord.js Client`, `Logger`.
- Produces: `class PanelManager { constructor(client: Client, descriptor: PanelDescriptor, state: PanelStateStore, logger: Logger); protected abstract buildPayload(guild: Guild): PanelPayload; ensure(force?: boolean): Promise<Message> }`; `PanelDescriptor { name: string; guildId: string; channelId: string }`; `PanelStateStore { get(): PanelState | null; set(state: PanelState): void }`.

- [ ] **Step 1: Tulis test yang gagal**

`panel.state.test.ts`: `set` lalu `get` mengembalikan nilai yang sama; file berisi JSON rusak → `get()` mengembalikan `null` dan memanggil logger error.

`panel.manager.test.ts` dengan fake client + fake channel:
- state menunjuk pesan yang masih ada → `edit` dipanggil, `send` tidak.
- state menunjuk pesan yang hilang (`fetch` reject) → `send` dipanggil dan `state.set` menerima id baru.
- `ensure(true)` → pesan lama dihapus lalu `send`.
- `channel.send` melempar error → `ensure` menolak/mengembalikan error yang sudah dilog; state tidak diperbarui.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/core/panel.manager.test.ts src/features/tickets/panel.state.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Pindahkan `PanelStateStore` apa adanya (path data tetap `data/panel.json`, `data/verification-panel.json`). `PanelManager` mempertahankan urutan: ambil guild → channel → state → fetch pesan → edit; force → hapus pesan lama (abaikan error) → send. Tangkap error fetch/send dan log; jangan crash.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/core/panel.manager.test.ts src/features/tickets/panel.state.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/panel.manager.ts src/core/panel.manager.test.ts src/features/tickets/panel.state.ts src/features/tickets/panel.state.test.ts
git commit -m "refactor(phase-2): port panel manager with tests"
```

### Task 10: Command panel dan ready listener

**Files:**
- Create: `src/features/tickets/ticket.views.ts`, `src/features/verification/verification.views.ts`, `src/features/tickets/ticket.panel.manager.ts`, `src/features/verification/verification.panel.manager.ts`, `src/commands/ticket-panel.ts`, `src/commands/verification-panel.ts`, `src/listeners/ready.ts`
- Modify: `src/core/services.ts` (isi `panels`)
- Test: `src/listeners/ready.test.ts`

**Interfaces:**
- Consumes: `PanelManager`, `PanelStateStore`, `ids`, `theme`, `replyEphemeral`.
- Produces: `runReadyTasks(deps: { ticketPanel, verificationPanel, tickets }, guild: Guild): Promise<void>`; dua command Sapphire.

- [ ] **Step 1: Tulis test yang gagal**

`ready.test.ts` dengan fake panel/service: kedua `ensure()` dipanggil sekali, `cleanupStale(guild)` dipanggil sekali, dan dipanggil dua kali ready tetap hanya sekali per boot (guard boolean).

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/listeners/ready.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Dua view dipindah ke `features/`: `ticket.views.ts` dan `verification.views.ts` memakai `theme`, `ids`, dan `embed.kit` (bukan warna/customId literal). Dua subclass panel hanya menyediakan `buildPayload` memakai view tersebut. Command `ticket-panel`/`verification-panel`: cek `ManageGuild` → `replyEphemeral('❌ Butuh permission **Manage Server**.')`; `deferReply({ flags: Ephemeral })`; `ensure(true)`; balas URL panel atau pesan gagal. Isi `services.panels` di `createServices()` dengan dua manager itu (sebelumnya `{}`). Listener `ready` satu kali (`once: true`) mengambil guild dari `config.guildId`, lalu memanggil `runReadyTasks`.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/listeners/ready.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/tickets/ticket.views.ts src/features/verification/verification.views.ts src/features/tickets/ticket.panel.manager.ts src/features/verification/verification.panel.manager.ts src/commands/ticket-panel.ts src/commands/verification-panel.ts src/listeners/ready.ts src/listeners/ready.test.ts src/core/services.ts
git commit -m "refactor(phase-2): add panel commands and ready listener"
```

### Task 11: Interaction handler untuk 5 tombol

**Files:**
- Create: `src/interaction-handlers/ticket-open.ts`, `ticket-close.ts`, `ticket-close-confirm.ts`, `ticket-close-cancel.ts`, `verify-start.ts`, `src/interaction-handlers/registry.ts`
- Test: `src/interaction-handlers/registry.test.ts`, `src/interaction-handlers/verify-start.test.ts`

**Interfaces:**
- Consumes: `ids`, `TicketService`, `VerificationService`.
- Produces: `handlerFor(customId: string): CustomId | null`; lima `InteractionHandler` dengan `InteractionHandlerTypes.Button`.

- [ ] **Step 1: Tulis test yang gagal**

`registry.test.ts`: setiap id di `ids` memetakan ke dirinya sendiri; id asing → `null`.
`verify-start.test.ts`: `run()` memanggil `verification.handle(interaction)` sekali dan mengembalikan hasilnya.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/interaction-handlers`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Setiap handler: `parse(interaction) { return handlerFor(interaction.customId) === ids.<id>; }`, `run(interaction) { return this.container.services.<service>.<method>(interaction); }`. `ticket-close-cancel` memanggil `updateEphemeral(interaction, 'Dibatalkan.')`.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/interaction-handlers && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/interaction-handlers
git commit -m "refactor(phase-2): route ticket and verification buttons with interaction handlers"
```

### Task 12: Hapus InteractionRouter

**Files:**
- Delete: `src/core/InteractionRouter.ts`, `src/commands/CommandAccess.ts`, `src/ui/TicketViews.ts`, `src/ui/VerificationViews.ts`, `src/commands/TicketPanelCommand.ts`, `src/commands/VerificationPanelCommand.ts`
- Modify: `src/core/BertautBot.ts` (hapus pemakaian router; file utuh dihapus di Task 19)

**Interfaces:**
- Consumes: semua dari Task 9-11.
- Produces: tidak ada jalur dispatch manual yang tersisa.

- [ ] **Step 1: Ganti pemakaian**

Hapus `new InteractionRouter(...)` dan listener `interactionCreate` manual dari `BertautBot`; Sapphire yang menangani command dan button. View sudah dipindah ke `src/features/*/**.views.ts` di Task 10, jadi di sini hanya file lama yang dihapus.

- [ ] **Step 2: Verifikasi tidak ada referensi**

Run: `rg "InteractionRouter|CommandAccess|TicketViews|VerificationViews" src`
Expected: tidak ada hasil.

- [ ] **Step 3: Test dan build**

Run: `npm test && npm run typecheck && npm run build`
Expected: PASS.

- [ ] **Step 4: Deploy gate**

Deploy ke VPS (`bash setup.sh`), lalu cek log: 6 command terdaftar, panel tidak dobel, tombol buka/tutup tiket dan verifikasi bekerja.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "refactor(phase-2): remove manual interaction router"
```

### Task 13: Repository JSON tervalidasi

**Files:**
- Create: `src/core/repository.ts`, `src/core/repository.test.ts`
- Modify: `src/core/json.file.ts` (baru) untuk baca/tulis atomik

**Interfaces:**
- Consumes: `zod`, `fs/promises`, `Logger`.
- Produces: `interface Repository<T> { getAll(): Promise<T[]>; get(id: string): Promise<T | null>; save(id: string, value: T): Promise<void>; delete(id: string): Promise<void> }`; `class JsonRepository<T> implements Repository<T>` dengan constructor `(filePath: string, schema: z.ZodType<T>, logger: Pick<Logger,'error'>)`; bentuk file `Record<string, T>`.

- [ ] **Step 1: Tulis test yang gagal**

```ts
test('menyimpan dan membaca kembali', async () => { await repo.save('1', value); assert.deepEqual(await repo.get('1'), value); });
test('file rusak menghasilkan kosong dan log, bukan crash', async () => { await writeFile(file, '{oops'); assert.deepEqual(await repo.getAll(), []); assert.equal(errors.length, 1); });
test('nilai tidak valid dilewati', async () => { await writeFile(file, JSON.stringify({ a: { id: 1 } })); assert.deepEqual(await repo.getAll(), []); });
test('tidak meninggalkan file .tmp', async () => { await repo.save('1', value); assert.equal((await readdir(dir)).some((f) => f.endsWith('.tmp')), false); });
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/core/repository.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

`json.file.ts`: `readJson<T>(file, fallback)` dan `writeJsonAtomic(file, value)` (`mkdir -p`, tulis `${file}.tmp`, `rename`). `JsonRepository` membaca `Record<string,T>`, memvalidasi tiap nilai dengan schema; nilai gagal → log + dilewati; error parse → log + `{}`. `save` membaca dulu, menambah/mengganti, lalu tulis atomik; `delete` menghapus key.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/core/repository.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/repository.ts src/core/repository.test.ts src/core/json.file.ts
git commit -m "refactor(phase-3): add validated JSON repository"
```

### Task 14: Fitur tiket

**Files:**
- Create: `src/features/tickets/ticket.schema.ts`, `ticket.repository.ts`, `ticket.service.ts`
- Modify: `src/core/services.ts` (pakai TicketService baru)
- Test: `src/features/tickets/ticket.repository.test.ts`, `src/features/tickets/ticket.service.test.ts`

**Interfaces:**
- Consumes: `JsonRepository`, `ids`, `theme`, `embed`, `components.kit`.
- Produces: `TicketRecord { channelId: string; userId: string; username: string; openedAt: number | string }` (string untuk data lama ISO, number untuk data baru); `TicketRepository { all(); get(userId); set(userId, record); delete(userId); findByChannel(channelId) }`; `nextTicketName(existingNames: string[], username: string): string`; `TicketService` dengan `open`, `askClose`, `confirmClose`, `handleChannelDelete(channelId)`, `cleanupStale(guild)`.

- [ ] **Step 1: Tulis test yang gagal**

`ticket.service.test.ts`:
- `nextTicketName([], 'anna')` → `ticket-anna`; `nextTicketName(['ticket-anna'], 'anna')` → `ticket-anna-2`.
- `open` dengan user yang sudah punya tiket → pesan `kamu sudah punya tiket`, tidak membuat channel.
- `cleanupStale` menghapus record untuk channel yang sudah tidak ada dan mengembalikan jumlahnya.

`ticket.repository.test.ts`: roundtrip `set/get/delete`, `findByChannel` menemukan record yang benar.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/features/tickets`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Pindahkan logika dari `src/services/TicketService.ts` tanpa mengubah perilaku: nama channel `ticket-<username>-N`, permission overwrites yang sama, konfirmasi tombol tutup, hapus channel setelah 5 detik, mention staff dari `staffPingRoleIds`. Service menerima `{ config, repository, logger, client }`; tidak memakai `Message` global. View memakai `theme` dan `components.kit`, customId dari `ids`.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/features/tickets`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/tickets
git commit -m "refactor(phase-3): extract ticket feature"
```

### Task 15: Fitur verifikasi

**Files:**
- Create: `src/features/verification/verification.service.ts`
- Modify: `src/core/services.ts` (pakai VerificationService baru)
- Test: `src/features/verification/verification.service.test.ts`

**Interfaces:**
- Consumes: `BotConfig`, `StaffLogger`, `ids`, `theme`.
- Produces: `resolveVerificationRoles(roleIds: Iterable<string>, verifyRoleId: string, tamuRoleId: string): { add: string[]; remove: string[] }`; `VerificationService.handle(interaction)`.

- [ ] **Step 1: Tulis test yang gagal**

```ts
test('sudah terverifikasi tidak menambah role lagi', () => {
  assert.deepEqual(resolveVerificationRoles(['verify'], 'verify', 'tamu'), { add: [], remove: ['tamu'] });
});
test('tamu dicabut saat verifikasi', () => {
  assert.deepEqual(resolveVerificationRoles(['tamu'], 'verify', 'tamu'), { add: ['verify'], remove: ['tamu'] });
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/features/verification`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Pindahkan dari `src/services/VerificationService.ts`: guard guild, `deferReply` ephemeral, pesan `✅ Kamu sudah terverifikasi...` dan `✅ Verifikasi berhasil...`, log ke `StaffLogger` dengan field Member/Role. Tanpa repository (spec §8.7).

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/features/verification`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/verification
git commit -m "refactor(phase-3): extract verification feature"
```

### Task 16: Client chat dan allowlist env OpenCode

**Files:**
- Create: `src/features/chat/clients/openai-compatible.client.ts`, `opencode-cli.client.ts`, `fallback.client.ts`, `opencode-env.ts`, `src/features/chat/types.ts`
- Test: `src/features/chat/clients/opencode-env.test.ts`, `fallback.client.test.ts`

**Interfaces:**
- Consumes: `fetch`, `child_process`, `zod` tidak diperlukan.
- Produces: `pickChildEnv(source: NodeJS.ProcessEnv): Record<string, string>`; `RateLimitError`; `ChatCompletionClient`; `FallbackChatClient` dengan `complete()` dan `getStats()`.

- [ ] **Step 1: Tulis test yang gagal**

```ts
test('meneruskan hanya env yang diizinkan', () => {
  const env = pickChildEnv({ PATH: '/bin', HOME: '/home/x', DISCORD_TOKEN: 't', INSTABOX_API_KEY: 'k', SSH_AUTH_SOCK: '/s' });
  assert.deepEqual(env, { PATH: '/bin', HOME: '/home/x' });
});

test('fallback hanya pada RateLimitError', async () => {
  const second = { complete: async () => 'ok' };
  const client = new FallbackChatClient([{ client: failingRateLimit, model: 'a' }, { client: second, model: 'b' }]);
  assert.equal(await client.complete({ model: 'x', messages: [], maxTokens: 16, temperature: 0 }), 'ok');
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/features/chat/clients`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Pindahkan ketiga client apa adanya (timeout, parsing, prune sesi). `opencode-env.ts` hanya meneruskan `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `TERM`, `LANG`, `LC_ALL`, `TZ`, `TMPDIR`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME`, `HTTPS_PROXY`, `HTTP_PROXY`, `ALL_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`; nilai kosong/undefined dilewati. `OpenCodeCliClient` memakai `pickChildEnv(process.env)`.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/features/chat/clients && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/chat
git commit -m "refactor(phase-3): extract chat clients with explicit child env"
```

### Task 17: Fitur Pokowi

**Files:**
- Create: `src/features/chat/pokowi.service.ts`, `pokowi.prompt.ts`, `pokowi.logic.ts`
- Modify: `src/core/services.ts` (pakai `PokowiService` baru)
- Test: `src/features/chat/pokowi.logic.test.ts`, `pokowi.service.test.ts`

**Interfaces:**
- Consumes: `FallbackChatClient`, `BotConfig`, `StaffLogger`, `truncateForDiscord`.
- Produces: `matchesPrefix(content: string, prefix: string): string | null`; `truncateForDiscord(text: string, limit?: number): string`; `class Cooldown { constructor(ms: number); take(userId: string, now?: number): boolean }`; `PokowiService` dengan `handleMessage(message)` dan `getStatus()`.

- [ ] **Step 1: Tulis test yang gagal**

```ts
test('prefix hanya cocok di awal dan case-insensitive', () => {
  assert.equal(matchesPrefix('pokowi halo', 'Pokowi'), 'halo');
  assert.equal(matchesPrefix('halo pokowi', 'Pokowi'), null);
});
test('potong 1900 karakter menyisakan elipsis', () => {
  assert.equal(truncateForDiscord('x'.repeat(2000)).length, 1900);
  assert.ok(truncateForDiscord('x'.repeat(2000)).endsWith('…'));
});
test('cooldown menolak panggilan kedua', () => {
  const cooldown = new Cooldown(10_000);
  assert.equal(cooldown.take('u', 0), true);
  assert.equal(cooldown.take('u', 1), false);
  assert.equal(cooldown.take('u', 10_000), true);
});
```

`pokowi.service.test.ts`: fake sender merekam `sendMessage`; command sukses → satu balasan; `sendMessage` melempar `MESSAGE_REFERENCE_UNKNOWN_MESSAGE` → fallback mengirim pesan baru; service mengabaikan channel selain `pokowiChannelId`.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/features/chat`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Pindahkan `POKOWI_SYSTEM_PROMPT` ke `pokowi.prompt.ts` tanpa mengubah isi. Orkestrasi (cooldown per user, `inFlight` per channel, typing interval 8 detik, ambil history, panggil rantai, potong 1900, statistik, fallback saat reference hilang) pindah ke service; I/O Discord lewat dependency `{ sendMessage, editMessage, sendTyping }`.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/features/chat && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/chat
git commit -m "refactor(phase-3): extract Pokowi chat feature"
```

### Task 18: Logger terstruktur dan error listener

**Files:**
- Create: `src/shared/logger.ts`, `src/listeners/chat-input-command-error.ts`, `src/listeners/interaction-handler-error.ts`
- Test: `src/shared/logger.test.ts`

**Interfaces:**
- Consumes: `@sapphire/framework` `LogLevel`, `container.logger`.
- Produces: `resolveLogLevel(raw?: string): LogLevel`; dua listener yang mencatat error dan (untuk interaksi) membalas pesan generik sekali saja.

- [ ] **Step 1: Tulis test yang gagal**

`logger.test.ts`: `'debug' → LogLevel.Debug`, `'warn' → LogLevel.Warn`, `undefined → LogLevel.Info`, nilai asing → `LogLevel.Info`.

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npx tsx --test src/shared/logger.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Listener memakai `container.logger.error({ err, command }, ...)`. Untuk interaksi: jika belum dibalas/deferred → `replyEphemeral('❌ Terjadi kesalahan. Coba lagi atau hubungi staff.')`; jika sudah → `followUp` ephemeral; jangan pernah menelan error tanpa log.

- [ ] **Step 4: Verifikasi**

Run: `npx tsx --test src/shared/logger.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/logger.ts src/shared/logger.test.ts src/listeners
git commit -m "refactor(phase-3): add structured logging and error listeners"
```

### Task 19: Bersihkan file lama, dokumentasi, dan verifikasi akhir

**Files:**
- Delete: `src/core/BertautBot.ts`, `src/core/InteractionRouter.ts`, `src/panels/**`, `src/ui/**`, `src/services/**`, `src/storage/**`, `src/commands/CommandAccess.ts`, `src/commands/PingCommand.ts`, `src/commands/InfoCommand.ts`, `src/commands/ServerInfoCommand.ts`, `src/commands/ChatbotStatusCommand.ts`, `src/commands/TicketPanelCommand.ts`, `src/commands/VerificationPanelCommand.ts`, `src/system/**`, `src/chat/**` (yang sudah dipindah)
- Modify: `AGENTS.md`, `DEPLOY.md`, `eslint.config.mjs` (`no-console: 'error'`), `package.json` (test count jika berubah)

**Interfaces:**
- Consumes: seluruh hasil Task 1-18.
- Produces: struktur `src` final sesuai spec §8.2; dokumentasi sesuai kenyataan.

- [ ] **Step 1: Hapus dan rapikan**

Hapus file lama satu per satu; setelah tiap penghapusan jalankan `npm run typecheck` agar import yang tertinggal langsung terlihat.

- [ ] **Step 2: Naikkan aturan lint**

Ubah `no-console` menjadi `'error'`, lalu `rg "console\." src` → tidak ada hasil (kecuali test).

- [ ] **Step 3: Verifikasi penuh**

Run: `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`
Expected: semua PASS; jumlah test ≥ 41 (test lama yang relevan tetap ada, test baru bertambah).

- [ ] **Step 4: Smoke test di VPS**

```bash
cd /data/home/bertaut-bot && bash setup.sh
```

Cek: login `Pokowi#0756`, 6 command terdaftar, command dari akun tanpa role Bertaut ditolak, panel tidak dobel, tiket bisa dibuka/ditutup, verifikasi memberi role, Pokowi menjawab di `#💬｜general`, `/info` menampilkan 12 field, `systemctl --user status bertaut-bot` aktif dan hanya satu proses node.

- [ ] **Step 5: Dokumentasi**

`AGENTS.md`: peta kode baru (Sapphire pieces, features, shared), perintah `lint/format`, alasan allowlist env, jumlah test. `DEPLOY.md`: dependency baru, urutan deploy, rollback `--ref`, catatan versi Sapphire.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(phase-4): remove legacy modules and update docs"
```

## Koreksi pasca-review

Review whole-branch menemukan gap yang tidak tercantum di task di atas; implementasi
final sudah mencakup koreksi berikut:

- `MessageCreate` listener memanggil `PokowiService.handleMessage`; `ChannelDelete`
  listener memanggil `TicketService.handleChannelDelete`; `ChatInputCommandDenied`
  membalas ephemeral; listener `error` Discord mencatat error client.
- `baseUserDirectory: __dirname` supaya `npm run dev` memindai `src`, dan
  `ApplicationCommandRegistries.setDefaultGuildIds([guildId])` supaya command
  terdaftar guild-scoped seperti implementasi lama.
- Nama command dikembalikan ke `/serverinfo` (bukan `/server-info`).
- `openedAt` menerima ISO string lama dan number baru; repository JSON menyerialkan
  operasi baca-tulis agar save bersamaan tidak saling menimpa.
- Error setelah `deferReply` memakai `editReply`, bukan `followUp`.
- Helper `ButtonHandler` dan registry dipindah ke `src/core/` agar loader Sapphire
  tidak mencoba meng-instansiasi file helper sebagai piece.
- `@sapphire/plugin-logger` dihapus; logger bawaan `@sapphire/framework` sudah cukup.
- Default error listener Sapphire diaktifkan; listener kustom hanya mengirim balasan.

