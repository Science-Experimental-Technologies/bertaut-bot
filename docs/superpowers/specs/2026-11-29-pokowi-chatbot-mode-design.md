# Pokowi sebagai Chatbot (bukan agent) — Desain

Tanggal: 2026-11-29
Status: disetujui

## Intent

Pokowi harus berperilaku sebagai chatbot biasa: menerima pesan Discord, membalas teks,
selesai. Ia tidak boleh punya kemampuan membaca file, menjalankan shell, membuka
internet, atau memanggil MCP — karena siapa pun di `#💬｜general` bisa menyuruhnya
membaca `.env` yang berisi `DISCORD_TOKEN`.

Karena itu masalahnya bukan "membatasi tool", melainkan memastikan tidak ada tool yang
tersedia sama sekali.

## Keputusan yang sudah diambil

- **B utama**: OpenCode CLI dengan agent kustom `pokowi` yang seluruh tool-nya dimatikan.
- **A fallback**: bila OpenCode mengembalikan rate limit, jawaban diambil dari
  Pollinations (API chat murni, tanpa tool).

## Temuan yang mendasari

- `opencode run` selalu memakai agent; agent `build` bawaan punya izin `*/* = allow`
  sehingga `permission`/`permissions` di config **tidak** bisa memblokir `shell`.
- Agent berbasis file (`~/.config/opencode/agent/<name>.md`) **bisa** mencabut tool lewat
  frontmatter `tools:`. Terbukti: setelah `shell: false`, tool `shell` hilang dan model
  jatuh ke tool `execute` (Code Mode VM). Maka `execute` juga wajib dimatikan.
- MCP server `instabox` dan `open-computer-use` selalu ter-load dari config global
  Instabox; `OPENCODE_CONFIG_DIR` tidak menghapusnya. Schema config mendukung
  `mcp.<name>.enabled = false`.
- Proses anak mewarisi environment bot, termasuk `DISCORD_TOKEN`.
- `POKOWI_OPENCODE_PROXY` kosong saat ini jatuh ke default `http://127.0.0.1:41987`
  (proxy openhop di PC lokal) — di VPS alamat itu tidak ada. Ini bug laten.

## Arsitektur

1. **Agent file** `deploy/opencode/agent/pokowi.md` di repo; `setup.sh` menyalinnya ke
   `~/.config/opencode/agent/pokowi.md`. Frontmatter: `mode: primary`, `steps: 1`,
   `tools` seluruhnya `false` (termasuk `"*"`, `execute`, `webfetch`, `websearch`,
   `browser`, `lsp`, `subagent`, `skill`).
2. **MCP dimatikan per-spawn** lewat `OPENCODE_CONFIG_CONTENT` yang di-set oleh
   `OpenCodeCliClient`: `{"mcp":{"instabox":{"enabled":false},"open-computer-use":{"enabled":false}}}`.
   Tidak bisa ditimpa file config Instabox karena env content di-merge terakhir.
3. **Environment anak dibersihkan**: semua variabel `DISCORD_*` dan `POKOWI_*` dibuang
   sebelum spawn, sehingga token tidak pernah masuk ke proses OpenCode.
4. **`--agent pokowi`** dikirim oleh klien; nama agent dapat diubah lewat
   `POKOWI_OPENCODE_AGENT`.
5. **Fallback**: `FallbackChatClient` membungkus klien OpenCode. Hanya `RateLimitError`
   yang memicu fallback; error lain diteruskan apa adanya. Model fallback di-set lewat
   `POKOWI_FALLBACK_MODEL` (default `openai-fast`).

## Perubahan config

| Key | Default | Arti |
|---|---|---|
| `POKOWI_OPENCODE_AGENT` | `pokowi` | agent yang dipakai `opencode run --agent` |
| `POKOWI_FALLBACK_PROVIDER` | `pollinations` | `pollinations` atau `none` |
| `POKOWI_FALLBACK_MODEL` | `openai-fast` | model untuk jalur fallback |
| `POKOWI_OPENCODE_PROXY` | tidak diset → `http://127.0.0.1:41987`; diset kosong → tanpa proxy | proxy HTTP untuk OpenCode |

## Non-goals

- Tidak menambahkan tool apa pun, termasuk web search.
- Tidak mengubah perilaku ticket/verification/panel.
- Tidak memakai rotasi egress, Tor, WARP pool, atau proxy publik.
- Tidak login ulang di VPS; credential yang ada dipakai apa adanya.

## Anti-goals

- Model bisa membaca `.env`, `DISCORD_TOKEN`, atau file repo.
- Model bisa menjalankan perintah shell.
- Bot diam total saat OpenCode kena limit padahal fallback tersedia.
- Dua instance bot hidup bersamaan.

## Verifikasi

- `npm test`, `npm run typecheck`, `npm run build`.
- Unit test: `--agent` terkirim, env ter-scrub, `OPENCODE_CONFIG_CONTENT` memuat MCP
  disabled, fallback hanya aktif untuk `RateLimitError`.
- Di VPS: `opencode debug agents` memuat `pokowi`; `setup.sh --check` hijau.
- Uji chat nyata menunggu kuota free OpenCode pulih (±20 jam); selama itu fallback
  Pollinations yang menjawab.
