# Stay VC Design

## Intent

Discord menampilkan durasi ruang voice (mis. `VC #1 33:28:26`) dan mereset durasi itu saat semua member keluar. Bot harus tetap terhubung ke satu VC pilihan supaya ruang dan durasinya tetap online minimal 24 jam.

## Goals

- Command staff `/stay-vc <vc>` untuk menyuruh bot masuk dan menetap di VC.
- Bertahan melewati restart/deploy: state disimpan di `data/stay-vc.json`, lalu rejoin otomatis saat ready.
- Watchdog 30 detik + reconnect backoff 5 detik sampai maksimal 5 menit, tanpa batas percobaan.
- `/stay-vc-leave` untuk berhenti dan menghapus state.
- `/stay-vc-status` untuk melihat channel, durasi sesi, fase koneksi, percobaan, dan error terakhir.
- Self-deaf dan self-mute agar bot tidak mengganggu.

## Non-goals

- Memutar audio atau musik.
- Menjaga lebih dari satu VC sekaligus.
- Mengubah panel, tiket, verifikasi, atau persona Riski.

## Approach

- Tambah dependency `@discordjs/voice` dan `libsodium-wrappers`.
- Tambah intent `GatewayIntentBits.GuildVoiceStates`.
- `StayVcStore` membaca/menulis JSON `{ guildId, channelId, joinedAt }` secara atomik.
- `StayVcService` memakai `StayVcConnector` yang bisa di-fake di test; implementasi produksi `DiscordVoiceConnector` memakai `joinVoiceChannel`.
- Command memvalidasi bahwa ID adalah voice channel di guild dan bot punya izin Connect.
- `ready` listener memanggil `stayVc.restore()`; dep baru ditambahkan ke `ReadyDependencies`.

## Constraints

- Tidak ada env baru.
- Hanya satu koneksi aktif; join baru menghancurkan koneksi lama.
- Jangan pernah print token/`.env`.
- Instabox bisa suspend; Cloudflare keepalive yang ada harus tetap aktif. Saat mesin mati, timer Discord tetap reset; watchdog memperkecil jeda.

## Verification

- Unit test store, service (join/leave/restore/reconnect/status), parser command, dan ready wiring.
- `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.
- Deploy, lalu `/stay-vc 1520347100196507658` (VC #1), cek bot muncul di VC dan status menunjukkan connected; biarkan melewati satu restart service untuk memastikan restore.

## Files

- `src/features/voice/stay-vc.store.ts` + test
- `src/features/voice/stay-vc.service.ts` + test
- `src/features/voice/stay-vc.connector.ts`
- `src/commands/stay-vc.ts`, `stay-vc-leave.ts`, `stay-vc-status.ts`
- `src/core/services.ts`, `src/listeners/ready.ts` + test, `src/client.ts`, `src/listeners/ready.test.ts`
- `package.json`, `package-lock.json`
- `AGENTS.md`
