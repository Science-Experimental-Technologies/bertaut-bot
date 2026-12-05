# Riski Identity + BERTAUT Internals Design

## Intent

Bot Discord ini dipakai sebagai persona **Riski** supaya terasa unik dan menarik perhatian. Agar tidak ada lagi nama lama "Pokowi" di kode dan konfigurasi, semua identifier internal diganti menjadi **BERTAUT/bertaut** mengikuti nama bot. Nama yang terlihat user tetap **Riski**.

## Goals

- Semua env key `POKOWI_*` menjadi `BERTAUT_*`; `.env` VPS ikut dimigrasikan tanpa mencetak isinya.
- Semua file, class, interface, property config, dan variabel internal `pokowi*` menjadi `bertaut*`.
- Persona, trigger, dan teks yang terlihat user memakai nama **Riski**:
  - system prompt: "Kamu Riski, cowok biasa ..."
  - contoh dialog berlabel `riski:`
  - default prefix `Riski` dan fallback `Halo Riski`
  - judul status embed dan teks info yang menyebut Pokowi menjadi Riski
- Agent OpenCode: file `deploy/opencode/agent/bertaut.md`, nama agent `bertaut`, isi persona Riski.
- Identitas Discord: username/global name dan nickname guild **"Riski BOT"**, avatar dari `assets/riski.jpg` (meme sapi "RISKI", disalin dari `C:\Users\bayus\OneDrive\Pictures\riskijpg.jpg`).
- Panel, command, dan alur verifikasi/tiket tidak berubah.

## Non-goals

- Mengubah plans/specs lama di `docs/superpowers/` yang menyebut Pokowi; itu catatan historis.
- Mengubah ID channel, role, guild, atau provider/model chat.
- Mengubah desain panel verifikasi/tiket.

## Approach

Satu kali rename mekanis di seluruh source + config, lalu migrasi `.env` VPS, deploy, dan set identitas Discord lewat API.

### Mapping

- Env: `POKOWI_*` -> `BERTAUT_*` (semua key yang ada di `src/config/schema.ts`).
  - `BERTAUT_PREFIX=Riski`
  - `BERTAUT_OPENCODE_AGENT=bertaut`
- Config: `pokowiEnabled` -> `bertautEnabled`, dst. untuk seluruh property `pokowi*`.
- Service: `Services.pokowi` -> `Services.bertaut`.
- File:
  - `pokowi.service.ts` -> `bertaut.service.ts` (`PokowiService` -> `BertautService`)
  - `pokowi.logic.ts` -> `bertaut.logic.ts`
  - `pokowi.prompt.ts` -> `bertaut.prompt.ts`
  - test files ikut nama barunya
  - `deploy/opencode/agent/pokowi.md` -> `bertaut.md`
- Simbol: `POKOWI_SYSTEM_PROMPT` -> `BERTAUT_SYSTEM_PROMPT`, `buildPokowiMessages` -> `buildBertautMessages`, `PokowiService*`/`PokowiSender`/`PokowiChatStatus` -> `Bertaut*`.
- Fixture `fake-opencode.cjs`: `POKOWI_API_KEY` -> `BERTAUT_API_KEY`.
- `setup.sh`, `.env.example`, `AGENTS.md`, `DEPLOY.md` mengikuti nama baru.
- Riwayat `docs/superpowers/plans|specs/` lama dibiarkan.

### Migrasi VPS

1. Backup `.env` ke `~/bertaut-backups/env-<timestamp>.bak` (0600), tanpa mencetak isi.
2. Rename key `POKOWI_` -> `BERTAUT_` in place.
3. Set `BERTAUT_PREFIX=Riski` dan `BERTAUT_OPENCODE_AGENT=bertaut`.
4. Pastikan tidak ada key `POKOWI_` tersisa, lalu deploy lewat push + auto-update.
5. Cek service active dan log config bersih.

### Identitas Discord

- Upload avatar dari `assets/riski.jpg` via `PATCH /users/@me` (base64 data URI).
- Set username/display name `Riski BOT`; kalau username ditolak Discord, tetap set nickname guild `Riski BOT` via `PATCH /guilds/{guild}/members/@me`.
- Verifikasi lewat `GET /users/@me` dan member guild: nama + avatar hash berubah.

## Constraints

- Jangan mencetak token atau isi `.env`.
- Hanya satu instance bot; perubahan identitas dilakukan terhadap bot produksi.
- Test suite, typecheck, lint, format, dan build harus hijau sebelum deploy.
- Rollback: `git revert` + restore backup `.env`.

## Verification

- `npm test` (154+ test), `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.
- Auto-update: `last-success` sama dengan commit baru; `bertaut-bot.service` active.
- `GET /users/@me` mengembalikan username `Riski BOT`; member guild nickname `Riski BOT`; avatar URL baru.
- Trigger `Riski`/mention/reply tetap memicu balasan; `/chatbot-status` menampilkan nama Riski.

## Files

- `src/config/schema.ts`, `src/config/BotConfig.ts`, test config
- `src/features/chat/pokowi.*` -> `bertaut.*` (service, logic, prompt, tests)
- `src/core/services.ts`, `src/listeners/message-create*.ts`, `src/commands/chatbot-status.ts`, `src/commands/info.ts`
- `src/features/system/info.embed.ts`, `src/features/chat/status.embed.ts`
- `src/features/chat/clients/*`, `src/features/chat/clients/test-fixtures/fake-opencode.cjs`
- `deploy/opencode/agent/pokowi.md` -> `bertaut.md`, `setup.sh`, `.env.example`
- `AGENTS.md`, `DEPLOY.md`, `package.json` (jika ada teks Pokowi)
- `assets/riski.jpg` (baru, dari `riskijpg.jpg`)
- VPS `.env` (migrasi, tidak di-commit)
