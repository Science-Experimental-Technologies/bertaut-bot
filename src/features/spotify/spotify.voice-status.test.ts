import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  VoiceStatusSync,
  backoffFromError,
  formatVoiceStatus,
  normalizeVoiceStatus,
} from './spotify.voice-status';
import type { VoiceStatusChannel } from './spotify.voice-status';

const INTERVAL = 300_000;

function setup(options: { channel?: VoiceStatusChannel | null; intervalMs?: number } = {}) {
  const calls: Array<string | null> = [];
  const infos: string[] = [];
  const warns: string[] = [];
  let channel: VoiceStatusChannel | null =
    options.channel === undefined
      ? {
          setStatus: async (value) => {
            calls.push(value);
          },
        }
      : options.channel;

  const sync = new VoiceStatusSync({
    logger: {
      info: (message) => infos.push(message),
      warn: (message) => warns.push(message),
      error: (message) => warns.push(message),
    },
    resolveChannel: () => channel,
    intervalMs: options.intervalMs ?? INTERVAL,
  });

  return {
    sync,
    calls,
    infos,
    warns,
    setChannel(next: VoiceStatusChannel | null) {
      channel = next;
    },
  };
}

/** Selesaikan rantai await di dalam flush tanpa menunggu timer. */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

describe('formatVoiceStatus', () => {
  it('menulis judul dan artis', () => {
    assert.equal(
      formatVoiceStatus({ title: 'Selamat Jalan', artist: 'tipe-X' }),
      '🎵 Selamat Jalan — tipe-X',
    );
  });

  it('tanpa artis cuma judul', () => {
    assert.equal(formatVoiceStatus({ title: 'Selamat Jalan' }), '🎵 Selamat Jalan');
    assert.equal(
      formatVoiceStatus({ title: '  Selamat Jalan ', artist: '  ' }),
      '🎵 Selamat Jalan',
    );
  });
});

describe('normalizeVoiceStatus', () => {
  it('merapikan spasi dan mengosongkan teks kosong', () => {
    assert.equal(normalizeVoiceStatus('  🎵  A   B  '), '🎵 A B');
    assert.equal(normalizeVoiceStatus('   '), null);
    assert.equal(normalizeVoiceStatus(null), null);
  });

  it('memotong ke batas karakter Discord', () => {
    const value = normalizeVoiceStatus('x'.repeat(600));

    assert.equal(value?.length, 500);
    assert.ok(value?.endsWith('…'));
  });
});

describe('backoffFromError', () => {
  it('membaca retry_after detik dan retryAfter milidetik', () => {
    assert.equal(backoffFromError({ status: 429, rawError: { retry_after: 2 } }, INTERVAL), 2_000);
    assert.equal(
      backoffFromError({ status: 429, rawError: { retry_after: 3.5 } }, INTERVAL),
      3_500,
    );
    assert.equal(backoffFromError({ status: 429, retryAfter: 4_000 }, INTERVAL), 4_000);
  });

  it('jatuh ke interval dan dibatasi 30 menit', () => {
    assert.equal(backoffFromError({ status: 429 }, 90_000), 90_000);
    assert.equal(
      backoffFromError({ status: 429, rawError: { retry_after: 99_999 } }, INTERVAL),
      1_800_000,
    );
  });
});

describe('VoiceStatusSync', () => {
  it('update pertama langsung dikirim', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const harness = setup();
    t.after(() => harness.sync.dispose());

    harness.sync.update({ title: 'Lagu A' });
    await settle();

    assert.deepEqual(harness.calls, ['🎵 Lagu A']);
    assert.match(harness.infos[0] ?? '', /status VC diperbarui/);
  });

  it('menahan update dalam interval dan hanya mengirim yang terakhir', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const harness = setup();
    t.after(() => harness.sync.dispose());

    harness.sync.update({ title: 'Lagu A' });
    await settle();

    harness.sync.update({ title: 'Lagu B' });
    harness.sync.update({ title: 'Lagu C' });
    await settle();
    assert.equal(harness.calls.length, 1);

    t.mock.timers.tick(INTERVAL - 1);
    await settle();
    assert.equal(harness.calls.length, 1);

    t.mock.timers.tick(1);
    await settle();
    assert.deepEqual(harness.calls, ['🎵 Lagu A', '🎵 Lagu C']);
  });

  it('tidak mengirim ulang lagu yang sama', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const harness = setup();
    t.after(() => harness.sync.dispose());

    harness.sync.update({ title: 'Lagu A' });
    await settle();
    harness.sync.update({ title: 'Lagu A' });
    await settle();
    t.mock.timers.tick(INTERVAL);
    await settle();

    assert.equal(harness.calls.length, 1);
  });

  it('membersihkan status saat lagu berhenti', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const harness = setup();
    t.after(() => harness.sync.dispose());

    harness.sync.update({ title: 'Lagu A' });
    await settle();
    harness.sync.update(null);
    await settle();
    t.mock.timers.tick(INTERVAL);
    await settle();

    assert.deepEqual(harness.calls, ['🎵 Lagu A', null]);
    assert.match(harness.infos.at(-1) ?? '', /dibersihkan/);
  });

  it('tidak menulis apa pun kalau belum nyambung ke VC', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const harness = setup({ channel: null });
    t.after(() => harness.sync.dispose());

    harness.sync.update(null);
    harness.sync.update({ title: 'Lagu A' });
    await settle();

    assert.deepEqual(harness.calls, []);
    assert.deepEqual(harness.warns, []);
  });

  it('mengulang setelah rate limit sesuai retry_after', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    let attempt = 0;
    const calls: Array<string | null> = [];
    const harness = setup({
      channel: {
        setStatus: async (value) => {
          attempt += 1;

          if (attempt === 1) {
            throw Object.assign(new Error('rate limited'), { status: 429, retryAfter: 2 });
          }

          calls.push(value);
        },
      },
    });
    t.after(() => harness.sync.dispose());

    harness.sync.update({ title: 'Lagu A' });
    await settle();
    assert.equal(attempt, 1);
    assert.match(harness.warns[0] ?? '', /rate limit/);

    t.mock.timers.tick(2_000);
    await settle();

    assert.deepEqual(calls, ['🎵 Lagu A']);
  });

  it('tidak mengulang error izin', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    let attempt = 0;
    const harness = setup({
      channel: {
        setStatus: async () => {
          attempt += 1;
          throw Object.assign(new Error('Missing Permissions'), { status: 50013 });
        },
      },
    });
    t.after(() => harness.sync.dispose());

    harness.sync.update({ title: 'Lagu A' });
    await settle();
    t.mock.timers.tick(INTERVAL);
    await settle();

    assert.equal(attempt, 1);
    assert.match(harness.warns[0] ?? '', /Missing Permissions/);
  });

  it('dispose mematikan timer yang tertunda', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const harness = setup();

    harness.sync.update({ title: 'Lagu A' });
    await settle();
    harness.sync.update({ title: 'Lagu B' });
    await settle();
    harness.sync.dispose();

    t.mock.timers.tick(INTERVAL);
    await settle();

    assert.deepEqual(harness.calls, ['🎵 Lagu A']);
  });
});
