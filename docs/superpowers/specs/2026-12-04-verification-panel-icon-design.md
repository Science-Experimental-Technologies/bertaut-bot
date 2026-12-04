# Verification Panel Icon Design

## Intent

Panel verifikasi saat ini cuma teks dan terasa polos. Samakan dengan panel ticket: pakai icon server sebagai thumbnail di dalam section, supaya panel verifikasi punya visual tanpa aset baru.

## Goals

- Panel verifikasi memakai icon guild (`guild.iconURL({ size: 256 })`) sebagai thumbnail.
- Layout mengikuti ticket panel: section teks + thumbnail, separator, lalu tombol verifikasi.
- Kalau guild tidak punya icon, panel tetap tampil sebagai text display biasa.
- Panel lama otomatis ter-edit lewat `PanelManager.ensure()`; tidak perlu hapus manual.

## Non-goals

- Upload banner atau aset gambar baru.
- Mengubah teks, warna aksen, tombol, atau alur verifikasi.
- Mengubah panel ticket.

## Approach

- `VerificationViews.panel(guild: Guild)` membuat `SectionBuilder` dengan `TextDisplayBuilder` dan `ThumbnailBuilder` bila `guild.iconURL({ size: 256 })` mengembalikan URL.
- Tanpa icon, tambahkan `TextDisplayBuilder` langsung ke container.
- `VerificationPanelManager.buildPayload(guild)` meneruskan guild ke `views.panel(guild)`.
- Test `verification.views.test.ts` diperluas untuk dua kasus: ada icon dan tanpa icon.

## Files

- `src/features/verification/verification.views.ts`
- `src/features/verification/verification.views.test.ts`
- `src/features/verification/verification.panel.manager.ts`

## Verification

- `npx tsx --test src/features/verification/verification.views.test.ts`
- `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.
