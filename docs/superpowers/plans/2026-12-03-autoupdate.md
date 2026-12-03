# Auto-update Instabox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** VPS BERTAUT otomatis mengecek `master` tiap 5 menit dan self-update hanya saat ada commit baru, dengan lock, state commit sukses, backoff, health check, dan rollback.

**Architecture:** Satu skrip Bash `deploy/instabox/fetchs.sh` dijalankan systemd user timer. Skrip membandingkan SHA remote dengan `last-success`, lalu memanggil `setup.sh` yang sudah idempotent. Unit systemd dipasang lewat `setup.sh --with-autoupdate`.

**Tech Stack:** Bash, git, flock, systemd user units, `setup.sh` yang sudah ada.

**Spec:** `docs/superpowers/specs/2026-12-03-autoupdate-design.md`

## Global Constraints

- Hanya branch `master`.
- Tidak pernah `git reset --hard`, `git clean`, atau `--force`.
- Tidak pernah mencetak isi `.env` atau token.
- Timer 5 menit; `setup.sh` hanya dipanggil saat commit berubah.
- Service lama harus tetap jalan kalau test/build gagal.
- Semua path bisa dioverride lewat environment untuk pengujian.

## Review Focus

- Remote tidak bisa dihubungi: skrip harus keluar 0 tanpa mengubah state.
- `setup.sh` gagal setelah `git pull`: `last-success` tidak boleh ikut berubah.
- Dua timer overlap: lock harus mencegah deploy ganda.
- HEAD detached karena rollback manual: auto-update harus skip.
- Tracked changes lokal: auto-update harus skip, bukan menimpa.

---

### Task 1: Skrip `fetchs.sh`

**Files:**
- Create: `deploy/instabox/fetchs.sh`

**Interfaces:**
- Consumes: `setup.sh` (argumen opsional `--ref <sha>`), `systemctl --user`.
- Produces: exit 0 untuk skip/sukses; exit 1 untuk kegagalan deploy.
- Env override: `APP_DIR`, `BRANCH`, `STATE_DIR`, `SERVICE_NAME`, `SETUP_SCRIPT`, `SYSTEMCTL`, `REMOTE`, `TIMEOUT_SECONDS`, `HEALTH_WAIT_SECONDS`, `MAX_FAILURES`.

- [ ] **Step 1: Tulis skrip dengan strict mode dan helper log**

Gunakan `set -euo pipefail`, `log()`, `warn()`, dan set `XDG_RUNTIME_DIR`/`DBUS_SESSION_BUS_ADDRESS` untuk `systemctl --user` lewat SSH.

- [ ] **Step 2: Implementasikan state, pause, lock, dan backoff**

File state di `$STATE_DIR`: `last-success`, `last-attempt`, `fail-count`, `next-attempt`, `autoupdate.disabled`, `update.lock`. Gunakan `flock -n 9`.

- [ ] **Step 3: Implementasikan pengecekan remote dan guard**

`git symbolic-ref --short HEAD` harus `$BRANCH`; `git status --porcelain --untracked-files=no` harus kosong; `git ls-remote --exit-code "$REMOTE" "refs/heads/$BRANCH"` dengan `timeout 60`; `git merge-base --is-ancestor HEAD remote`.

- [ ] **Step 4: Implementasikan deploy, health check, dan failure policy**

Jalankan `timeout --kill-after=30 "$TIMEOUT_SECONDS" bash "$SETUP_SCRIPT"`. Tunggu `HEALTH_WAIT_SECONDS`, cek `systemctl --user is-active --quiet "$SERVICE_NAME"`. Sukses: tulis `last-success`, reset fail state. Gagal: catat attempt/fail/backoff; rollback dengan `setup.sh --ref <last-success>` hanya jika `HEAD` sudah berubah; pause setelah `MAX_FAILURES`.

- [ ] **Step 5: Verifikasi sintaks**

Run: `bash -n deploy/instabox/fetchs.sh`
Expected: exit 0 tanpa output.

- [ ] **Step 6: Commit**

```bash
git add deploy/instabox/fetchs.sh
git commit -m "feat: add lightweight self-update script"
```

### Task 2: Systemd units

**Files:**
- Create: `deploy/instabox/bertaut-update.service`
- Create: `deploy/instabox/bertaut-update.timer`

**Interfaces:**
- Service memakai placeholder `@APP_DIR@`, `@SERVICE_NAME@`, `@BRANCH@`.
- Timer memicu service tiap 5 menit.

- [ ] **Step 1: Tulis service oneshot**

`Type=oneshot`, `WorkingDirectory=@APP_DIR@`, `ExecStart=@APP_DIR@/deploy/instabox/fetchs.sh`, `Environment=APP_DIR=@APP_DIR@ SERVICE_NAME=@SERVICE_NAME@ BRANCH=@BRANCH@`, `Nice=10`, `IOSchedulingClass=idle`, `TimeoutStartSec=75min`, log ke journal.

- [ ] **Step 2: Tulis timer**

`OnBootSec=2min`, `OnUnitActiveSec=5min`, `AccuracySec=1min`, `Unit=bertaut-update.service`, `WantedBy=timers.target`.

- [ ] **Step 3: Verifikasi isi unit**

Run: `grep -E 'ExecStart|OnUnitActiveSec|Type=' deploy/instabox/bertaut-update.*`
Expected: placeholder dan jadwal terlihat benar.

- [ ] **Step 4: Commit**

```bash
git add deploy/instabox/bertaut-update.service deploy/instabox/bertaut-update.timer
git commit -m "feat: add systemd timer for auto-update"
```

### Task 3: Integrasi `setup.sh` dan dokumentasi

**Files:**
- Modify: `setup.sh`
- Modify: `DEPLOY.md`
- Modify: `AGENTS.md`

**Interfaces:**
- `setup.sh --with-autoupdate` memasang unit, `daemon-reload`, `enable --now bertaut-update.timer`.
- `setup.sh --check` menampilkan status timer.

- [ ] **Step 1: Tambah flag dan fungsi instalasi**

Tambah `WITH_AUTOUPDATE=0`, parsing `--with-autoupdate`, fungsi `install_autoupdate()` yang mengisi placeholder dengan `sed`, menyalin unit ke `$UNIT_DIR`, lalu enable timer. Panggil setelah service unit ditulis.

- [ ] **Step 2: Tambah status di `check()`**

Log `autoupdate: enabled/disabled` dan `autoupdate: active/inactive`; jangan menggagalkan check hanya karena timer mati.

- [ ] **Step 3: Dokumentasikan operasi**

`DEPLOY.md`: cara install, pause/resume, log, state, rollback, dan peringatan HEAD detached. `AGENTS.md`: catat entrypoint auto-update dan file state.

- [ ] **Step 4: Verifikasi sintaks**

Run: `bash -n setup.sh && bash -n deploy/instabox/fetchs.sh`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add setup.sh DEPLOY.md AGENTS.md
git commit -m "feat: install auto-update timer from setup"
```

### Task 4: Uji logika dengan repo sementara

**Files:**
- No repo changes; use a temporary directory.

- [ ] **Step 1: Siapkan remote bare + clone + fake `setup.sh`/`systemctl`**

Fake `setup.sh` mencatat argumen dan melakukan `git pull --ff-only`; fake `systemctl` mengembalikan active. Set `STATE_DIR` dan `APP_DIR` ke temp.

- [ ] **Step 2: Uji bootstrap, no-op, update, failure, dirty, detached, pause**

Expected:
- bootstrap menulis `last-success` tanpa memanggil setup;
- no-op tidak memanggil setup;
- commit baru memanggil setup dan memperbarui `last-success`;
- setup gagal tidak memperbarui `last-success` dan menulis backoff/pause;
- dirty/detached/pause semuanya skip.

- [ ] **Step 3: Hapus temp dan commit perbaikan jika ada**

Jika pengujian menemukan bug, perbaiki `fetchs.sh`, ulangi `bash -n`, lalu commit `fix: harden self-update checks`.

### Task 5: Deploy dan verifikasi nyata

**Files:**
- VPS `/data/home/bertaut-bot`.

- [ ] **Step 1: Push `master` dan deploy manual awal**

Run: `git push origin master`, lalu `ssh ... 'cd /data/home/bertaut-bot && git pull --ff-only && bash setup.sh --with-autoupdate'`.

- [ ] **Step 2: Verifikasi timer dan state**

Run: `systemctl --user list-timers bertaut-update.timer`, `systemctl --user status bertaut-update.timer`, `cat ~/.config/bertaut-bot/last-success`.
Expected: timer active, `last-success` = commit fitur.

- [ ] **Step 3: Uji update nyata**

Buat commit dokumentasi kecil, push, lalu jalankan `systemctl --user start bertaut-update.service` (atau tunggu timer). Expected: `last-success` berubah ke commit baru, service active, log journal menunjukkan sukses.

- [ ] **Step 4: Verifikasi kesehatan akhir**

Run: `bash setup.sh --check`, `systemctl --user is-active bertaut-bot.service`, `journalctl --user -u bertaut-update.service -n 50 --no-pager`.
Expected: service active, tidak ada error, log auto-update bersih.
