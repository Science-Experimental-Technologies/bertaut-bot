# Pokowi Discord Chat Context Design

## Intent

Pokowi harus terasa seperti cowok biasa yang ikut baca chat Discord, bukan asisten. Dia harus tahu siapa yang sedang dia balas, tidak membawa topik orang lain ke balasan orang berikutnya, bisa dipanggil lewat mention `@Pokowi` di awal, dan paham kalau seseorang me-reply pesannya.

## Goals

- Balasan fokus ke pengirim terakhir; history user lain tetap ada sebagai konteks, bukan percakapan aktif.
- Trigger `Pokowi`, `@Pokowi`, `<@botId>`, dan `<@!botId>` hanya berlaku di awal pesan.
- Reply ke pesan Pokowi memicu balasan tanpa prefix, dengan pesan yang di-reply sebagai konteks.
- Persona: cowok biasa di server, bukan asisten/CS; tidak mengklaim 100% manusia dan tidak langsung memperkenalkan diri sebagai bot.
- Tetap memakai seluruh history channel (opsi 3), cooldown per user, dan pembatasan channel yang sudah ada.

## Non-goals

- Memory per user atau penyimpanan percakapan ke disk.
- Context lintas channel.
- Akses tool, aktivitas fisik, atau klaim bisa melakukan hal di luar chat.
- Mengubah provider AI, model, atau cooldown.

## Approach

### Trigger

`src/features/chat/pokowi.logic.ts`:

- Ganti `matchesPrefix` menjadi `matchesTrigger(content, prefix, botUserId)`.
- Cocokkan hanya di awal, case-insensitive:
  - `Pokowi`
  - `@Pokowi`
  - `<@botId>`
  - `<@!botId>`
- Setelah trigger, buang spasi dan tanda baca pemisah.
- `halo Pokowi` dan `halo @Pokowi` tidak boleh cocok.

### Reply ke Pokowi

`src/features/chat/pokowi.service.ts`:

- Pesan diproses jika `matchesTrigger(...)` menghasilkan konten, atau pesan adalah reply ke pesan bot.
- Reply dideteksi dari `message.reference.messageId`; ambil `message.referencedMessage` atau fetch pesan tersebut.
- Hanya reply ke pesan bot yang memicu tanpa prefix.
- Konteks reply diambil satu level: pesan bot yang di-reply, plus pesan user yang dibalas oleh pesan bot itu jika ada.
- Kalau pesan yang di-reply sudah dihapus, tetap balas berdasarkan trigger; konteks reply dilewati.

### Prompt

`src/features/chat/pokowi.prompt.ts`:

- Persona baru:
  - "Kamu Pokowi, cowok biasa yang nongkrong di BERTAUT. Bukan asisten dan bukan customer service."
  - Kalau ditanya identitas, jawab santai sebagai cowok biasa; jangan klaim 100% manusia, jangan langsung bilang bot/AI.
  - Hapus aturan lama "Jangan mengaku manusia. Kalau ditanya: 'gw bot sih wkwk'."
  - Tetap larang klaim punya tool, bisa ketemuan, atau aktivitas fisik.
- Aturan membaca transcript:
  - History dibaca seperti chat Discord: nama sebelum pesan adalah pengirim; pesan assistant tanpa nama adalah pesan Pokowi.
  - Balas hanya pesan terakhir dari lawan bicara saat ini.
  - History dari orang lain adalah background; jangan lanjutkan topik atau penolakan mereka kalau lawan bicara sekarang tidak menyinggung.
  - Kalau orang baru masuk dengan topik lain, sambut dia dan jangan bawa topik sebelumnya.
- Tambah blok `KONTEKS SEKARANG` di system prompt berisi nama lawan bicara saat ini.
- Tambah opsi `replyContext` ke `buildPokowiMessages`; masukkan pesan yang di-reply sebelum trigger, dengan dedupe berdasarkan id.
- Tetap satu system message; konteks dinamis ditempel ke system prompt, bukan system message tambahan.

### Agent prompt

`deploy/opencode/agent/pokowi.md` disamakan dengan persona dan aturan transcript di atas, karena provider OpenCode memakai file agent ini.

## Files

- `src/features/chat/pokowi.logic.ts`
- `src/features/chat/pokowi.logic.test.ts`
- `src/features/chat/pokowi.prompt.ts`
- `src/features/chat/pokowi.service.ts`
- `src/features/chat/pokowi.service.test.ts`
- `src/features/chat/pokowi.persona.test.ts`
- `deploy/opencode/agent/pokowi.md`

## Tests

- Trigger teks di awal cocok; trigger teks di akhir tidak cocok.
- Mention `<@id>` dan `<@!id>` di awal cocok; mention di akhir tidak cocok.
- `@Pokowi` di awal cocok.
- Reply ke pesan bot memicu balasan tanpa prefix.
- Reply ke pesan user lain tanpa prefix tidak memicu.
- Prompt memuat nama lawan bicara saat ini dan instruksi fokus ke pesan terakhir.
- Prompt memuat konteks pesan yang di-reply.
- History user lain tetap ikut (opsi 3), tapi prompt menandai siapa yang harus dibalas.
- Persona prompt dan agent tidak lagi memuat "bot sih wkwk" atau "Jangan mengaku manusia".
- Persona memuat penanda cowok biasa/guy dan larangan klaim 100% manusia.

## Verification

- `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.
- Deploy lewat auto-update VPS; cek service aktif.
- Smoke test live oleh user di `#💬｜general`: mention di awal, mention di akhir, reply ke pesan Pokowi, dan dua user berbeda dengan topik berbeda.

## Risks

- Seluruh history tetap bisa membuat model terbawa topik lain. Mitigasi: instruksi eksplisit di system prompt dan label pengirim yang jelas. Kalau masih bleed, opsi 1 (filter per user) jadi fallback.
- Reply context bisa gagal diambil kalau pesan sudah dihapus; jangan gagalkan balasan utama.
- Mention harus dicek dari content, bukan `mentions.has`, supaya mention di akhir tidak memicu.
