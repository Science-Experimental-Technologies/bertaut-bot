import assert from 'node:assert/strict';
import test from 'node:test';
import { BotConfig } from '../../config/BotConfig';
import { buildInfoEmbed, fetchKeepaliveStatus, InfoEmbedInput } from './info.embed';

const config = new BotConfig({
  DISCORD_TOKEN: 'test-token',
  CLIENT_ID: 'test-client',
  BERTAUT_PROVIDER: 'opencode',
  BERTAUT_MODEL: 'nvidia/stepfun-ai/step-5-preview',
  BERTAUT_OPENCODE_FALLBACK_MODEL: 'opencode/mimo-v2.6-flash-free',
  BERTAUT_FALLBACK_PROVIDER: 'pollinations',
  BERTAUT_FALLBACK_MODEL: 'openai-fast',
});

function input(overrides: Partial<InfoEmbedInput> = {}): InfoEmbedInput {
  return {
    config,
    bot: { uptimeMs: 7_265_000, memoryMb: 84, pingMs: 41, guilds: 1, commands: 6 },
    host: {
      hostname: 'instabox-nexora',
      platform: 'linux',
      arch: 'x64',
      uptimeSec: 43_200,
      load: [0.12, 0.08, 0.05],
      memUsedMb: 1_204,
      memTotalMb: 7_964,
      diskUsedGb: 4.1,
      diskTotalGb: 20,
    },
    keepalive: {
      ok: true,
      worker: 'nexora-instabox-keepalive',
      cron: '*/5 * * * *',
      checkedAt: 1_795_900_000_000,
      machine: {
        state: 'running',
        free: true,
        autoSuspendAfterSeconds: 1800,
        maxRunMinutes: 120,
        cooldownUntil: null,
        autoSuspendedAt: null,
        runStartedAt: '2026-12-02T05:41:13Z',
      },
      error: null,
    },
    discord: { members: 55, channels: 12, roles: 9, boosts: 2 },
    chat: {
      enabled: true,
      inFlight: false,
      lastAttemptAt: 0,
      lastReplyAt: 0,
      replies: 3,
      errors: 0,
      tier: {
        tiers: 3,
        lastTier: 'nvidia/stepfun-ai/step-5-preview',
        lastLatencyMs: 4200,
        successes: 3,
        rateLimits: 1,
      },
    },
    ...overrides,
  };
}

test('embed memuat status bot, server, host, worker, dan mesin', () => {
  const embed = buildInfoEmbed(input(), 1_795_900_060_000);
  const json = embed.toJSON();
  const names = (json.fields ?? []).map((field) => field.name);
  const values = (json.fields ?? []).map((field) => field.value).join('\n');

  assert.ok(names.includes('Bot'));
  assert.ok(names.includes('Server Discord'));
  assert.ok(names.includes('Host'));
  assert.ok(names.includes('Cloudflare Worker'));
  assert.ok(names.includes('Mesin Instabox'));
  assert.ok(names.includes('Provider'));

  assert.match(values, /instabox-nexora/);
  assert.match(values, /55 member/);
  assert.match(values, /nexora-instabox-keepalive/);
  assert.match(values, /running/);
  assert.match(values, /max-run 120 menit/);
  assert.match(values, /auto-suspend 30 menit/);
  assert.equal(json.color, 0x57f287);
});

test('embed tetap rapi saat host, worker, dan server tidak tersedia', () => {
  const embed = buildInfoEmbed(
    input({ host: null, keepalive: null, discord: null }),
    1_795_900_060_000,
  );
  const values = (embed.toJSON().fields ?? []).map((field) => field.value).join('\n');

  assert.match(values, /tidak tersedia/);
  assert.match(values, /belum dikonfigurasi/);
  assert.doesNotMatch(values, /NaN|undefined|Infinity/);
});

test('embed menandai worker error dan cooldown', () => {
  const embed = buildInfoEmbed(
    input({
      keepalive: {
        ok: false,
        worker: 'nexora-instabox-keepalive',
        cron: '*/5 * * * *',
        checkedAt: 1_795_900_000_000,
        machine: {
          state: 'suspended',
          free: true,
          autoSuspendAfterSeconds: 1800,
          maxRunMinutes: 120,
          cooldownUntil: '2026-12-02T07:50:00Z',
          autoSuspendedAt: null,
          runStartedAt: null,
        },
        error: { code: 'machine_cooldown' },
      },
    }),
    1_795_900_060_000,
  );
  const values = (embed.toJSON().fields ?? []).map((field) => field.value).join('\n');

  assert.match(values, /tidak sehat/);
  assert.match(values, /machine_cooldown/);
  assert.match(values, /suspended/);
  assert.match(values, /cooldown s\.d\./);
});

test('fetchKeepaliveStatus mengirim token dan mem-parse status', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        worker: 'nexora-instabox-keepalive',
        cron: '*/5 * * * *',
        checkedAt: '2026-12-02T06:10:00Z',
        machine: {
          state: 'running',
          free: true,
          autoSuspendAfterSeconds: 1800,
          maxRunMinutes: 120,
          cooldownUntil: null,
          autoSuspendedAt: null,
          runStartedAt: '2026-12-02T05:41:13Z',
        },
        error: null,
      }),
    };
  }) as unknown as typeof fetch;

  const snapshot = await fetchKeepaliveStatus(
    'https://example.test/status',
    'secret-token',
    fakeFetch,
  );

  assert.equal(snapshot?.ok, true);
  assert.equal(snapshot?.machine?.state, 'running');
  assert.equal(snapshot?.checkedAt, Date.parse('2026-12-02T06:10:00Z'));
  assert.equal(
    (calls[0]?.init?.headers as Record<string, string> | undefined)?.authorization,
    'Bearer secret-token',
  );
});

test('fetchKeepaliveStatus null saat URL kosong', async () => {
  assert.equal(await fetchKeepaliveStatus('', 'secret-token'), null);
});

test('fetchKeepaliveStatus null saat jaringan gagal', async () => {
  const failing = (async () => {
    throw new Error('network down');
  }) as unknown as typeof fetch;

  assert.equal(await fetchKeepaliveStatus('https://example.test/status', '', failing), null);
});

test('fetchKeepaliveStatus melaporkan respons error worker', async () => {
  const failing = (async () => ({
    ok: false,
    status: 502,
    json: async () => ({
      ok: false,
      worker: 'nexora-instabox-keepalive',
      cron: '*/5 * * * *',
      checkedAt: '2026-12-02T06:10:00Z',
      machine: null,
      error: { code: 'upstream_error' },
    }),
  })) as unknown as typeof fetch;

  const snapshot = await fetchKeepaliveStatus('https://example.test/status', '', failing);

  assert.equal(snapshot?.ok, false);
  assert.equal(snapshot?.machine, null);
  assert.deepEqual(snapshot?.error, { code: 'upstream_error' });
});
