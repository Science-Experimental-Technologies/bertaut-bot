# Auto-update Instabox — Design

**Tanggal:** 2026-12-03
**Status:** disetujui

## Intent

Menghapus deploy manual tiap update. VPS BERTAUT mengecek `master` secara berkala,
lalu melakukan self-update hanya ketika ada commit baru yang belum pernah sukses
di-deploy. Service lama harus tetap jalan kalau update gagal.

## Goals

- Cek ringan tiap 5 menit, tanpa proses daemon tambahan.
- Bandingkan remote `master` dengan commit terakhir yang **sukses** deploy, bukan
  hanya `HEAD`, supaya kegagalan setelah `git pull` tidak dianggap sudah update.
- Jalankan `setup.sh` penuh hanya saat commit berubah: backup, `npm ci`, test,
  build, restart.
- Aman terhadap overlap, perubahan lokal, detached HEAD, dan rollback manual.
- Gagal test/build: service lama tetap jalan; retry dengan backoff.
- Gagal health check setelah restart: rollback ke commit sukses terakhir, lalu
  pause auto-update.
- Semua log ke journal; tidak pernah mencetak isi `.env`.

## Non-goals

- Webhook GitHub Actions atau deploy real-time.
- Update branch selain `master`.
- Merge otomatis atau menyelesaikan konflik.
- Mengelola secret, rotasi token, atau deploy key.
- Mengganti `setup.sh`.

## Approaches

1. **Bash + systemd user timer — dipilih.** Ringan, memakai tool yang sudah ada,
   tidak menambah runtime. Semua orchestration ada di `fetchs.sh`.
2. **TypeScript.** Lebih terstruktur, tetapi menambah build/runtime dan failure
   mode. Tidak membuat operasi git/systemd lebih andal.
3. **GitHub Actions push deploy.** Immediate, tetapi butuh SSH key dengan akses
   deploy di GitHub dan koneksi masuk; lebih sulit dikontrol dari server.

## Design

### File

- `deploy/instabox/fetchs.sh` — pengecek dan eksekutor update.
- `deploy/instabox/bertaut-update.service` — oneshot systemd user unit.
- `deploy/instabox/bertaut-update.timer` — timer 5 menit.
- `setup.sh` — opsi `--with-autoupdate` untuk memasang unit dan mengaktifkan timer.
- `DEPLOY.md`, `AGENTS.md` — dokumentasi operasional.

### State

Direktori state default `~/.config/bertaut-bot`, mode `0700`:

| File | Isi |
|---|---|
| `last-success` | SHA commit yang terakhir sukses di-deploy |
| `last-attempt` | SHA commit yang terakhir dicoba |
| `fail-count` | Jumlah kegagalan beruntun |
| `next-attempt` | Epoch retry berikutnya (backoff) |
| `autoupdate.disabled` | Penanda pause manual |
| `update.lock` | Lock `flock` agar tidak overlap |

### Alur `fetchs.sh`

1. Hormati `autoupdate.disabled`.
2. Ambil lock `flock -n`; kalau sudah berjalan, keluar.
3. Hormati backoff `next-attempt`.
4. Pastikan repo ada, branch `master`, dan tidak ada tracked changes.
5. Baca remote SHA via `git ls-remote` (timeout 60 detik). Gagal jaringan =
   keluar tanpa mengubah apa pun.
6. Kalau remote SHA == `last-success`, selesai.
7. Kalau state belum ada dan remote == `HEAD` dan service active, bootstrap state.
8. Kalau `HEAD` bukan ancestor remote (local ahead/diverged), skip.
9. Jalankan `timeout 1800 bash setup.sh`.
10. Tunggu 5 detik, cek `systemctl --user is-active`.
11. Sukses: tulis `last-success`, reset failure state.
12. Gagal:
    - tulis `last-attempt`, naikkan `fail-count`, pasang backoff 5/10/20/40/60 menit;
    - kalau `HEAD` sudah berubah dari `last-success`, rollback dengan
      `setup.sh --ref <last-success>`;
    - setelah 5 kegagalan, buat `autoupdate.disabled` dan log tindakan manual.

### Systemd

- Timer: `OnBootSec=2min`, `OnUnitActiveSec=5min`, `AccuracySec=1min`.
- Service: `Type=oneshot`, `Nice=10`, `IOSchedulingClass=idle`,
  `TimeoutStartSec=75min`, log ke journal.
- Unit memakai placeholder `@APP_DIR@`, `@SERVICE_NAME@`, `@BRANCH@` yang diisi
  `setup.sh` saat instalasi.

### Safety

- Tidak pernah `git reset --hard`, `git clean`, atau `--force`.
- Skip kalau tracked changes ada; perubahan user tidak dibuang.
- Skip kalau detached HEAD, supaya rollback `setup.sh --ref` tidak dibatalkan.
- Rollback hanya kalau `HEAD` benar-benar sudah bergerak dari commit sukses.
- Pause manual: `touch ~/.config/bertaut-bot/autoupdate.disabled`.
- Resume: hapus file pause, pastikan branch `master`, lalu jalankan timer.

## Verification

- `bash -n deploy/instabox/fetchs.sh`.
- Uji logika dengan repo sementara + fake `setup.sh`/`systemctl`: no-op, update,
  gagal test, dirty tree, detached, pause.
- Deploy fitur, pasang timer, lalu dorong satu commit dokumentasi dan biarkan
  `fetchs.sh` melakukan update nyata; cek commit VPS dan service active.
- `setup.sh --check` dan `systemctl --user list-timers`.
