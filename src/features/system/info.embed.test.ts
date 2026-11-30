import assert from 'node:assert/strict';
import test from 'node:test';
import { BotConfig } from '../../config/BotConfig';
import {
  buildInfoEmbed,
  collectKeepaliveState,
  fetchWatchdogSnapshot,
  InfoEmbedInput,
} from './info.embed';

const config = new BotConfig({
  DISCORD_TOKEN: 'test-token',
  CLIENT_ID: 'test-client',
  POKOWI_PROVIDER: 'opencode',
  POKOWI_MODEL: 'nvidia/stepfun-ai/step-5-preview',
  POKOWI_OPENCODE_FALLBACK_MODEL: 'opencode/mimo-v2.6-flash-free',
  POKOWI_FALLBACK_PROVIDER: 'pollinations',
  POKOWI_FALLBACK_MODEL: 'openai-fast',
});

function input(overrides: Partial<InfoEmbedInput> = {}): InfoEmbedInput {
  return {
    config,
    bot: { uptimeMs: 7_265_000, memoryMb: 84, pingMs: 41, guilds: 1, commands: 6 },
    host: {
      hostname: 'instabox-bertaut',
      platform: 'linux',
      arch: 'x64',
      uptimeSec: 43_200,
      load: [0.12, 0.08, 0.05],
      memUsedMb: 1_204,
      memTotalMb: 7_964,
      diskUsedGb: 4.1,
      diskTotalGb: 20,
    },
    keepalive: 'active',
    watchdog: {
      repo: 'Science-Experimental-Technologies/bertaut-bot',
      workflow: 'instabox-watchdog.yml',
      status: 'completed',
      conclusion: 'success',
      updatedAt: 1_795_900_000_000,
      htmlUrl: null,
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

test('embed memuat status bot, server, host, keepalive, dan watchdog', () => {
  const embed = buildInfoEmbed(input(), 1_795_900_060_000);
  const json = embed.toJSON();
  const names = (json.fields ?? []).map((field) => field.name);
  const values = (json.fields ?? []).map((field) => field.value).join('\n');

  assert.ok(names.includes('Bot'));
  assert.ok(names.includes('Server Discord'));
  assert.ok(names.includes('Host'));
  assert.ok(names.includes('Keepalive'));
  assert.ok(names.includes('Watchdog'));
  assert.ok(names.includes('Provider'));

  assert.match(values, /instabox-bertaut/);
  assert.match(values, /55 member/);
  assert.match(values, /success/);
  assert.match(values, /nvidia\/stepfun-ai\/step-5-preview/);
});

test('embed tetap rapi saat host, keepalive, dan watchdog tidak tersedia', () => {
  const embed = buildInfoEmbed(
    input({ host: null, keepalive: 'unknown', watchdog: null, discord: null }),
    1_795_900_060_000,
  );
  const values = (embed.toJSON().fields ?? []).map((field) => field.value).join('\n');

  assert.match(values, /tidak tersedia/);
  assert.doesNotMatch(values, /NaN|undefined|Infinity/);
});

test('fetchWatchdogSnapshot mengambil run terakhir', async () => {
  const calls: string[] = [];
  const fakeFetch = (async (url: string) => {
    calls.push(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        workflow_runs: [
          {
            status: 'completed',
            conclusion: 'success',
            updated_at: '2026-11-30T06:12:10Z',
            html_url: 'https://example.test/run/1',
          },
        ],
      }),
    };
  }) as unknown as typeof fetch;

  const snapshot = await fetchWatchdogSnapshot('owner/repo', 'watch.yml', fakeFetch);

  assert.equal(snapshot?.status, 'completed');
  assert.equal(snapshot?.conclusion, 'success');
  assert.equal(snapshot?.updatedAt, Date.parse('2026-11-30T06:12:10Z'));
  assert.match(
    calls[0] ?? '',
    /api\.github\.com\/repos\/owner\/repo\/actions\/workflows\/watch\.yml\/runs/,
  );
});

test('fetchWatchdogSnapshot mengembalikan null saat request gagal', async () => {
  const failing = (async () => ({
    ok: false,
    status: 500,
    json: async () => ({}),
  })) as unknown as typeof fetch;
  const snapshot = await fetchWatchdogSnapshot('owner/repo', 'watch.yml', failing);

  assert.equal(snapshot, null);
});

test('collectKeepaliveState memetakan keluaran systemctl', async () => {
  const run = (output: string) => async () => output;

  assert.equal(await collectKeepaliveState('instabox-keepalive', run('active\n')), 'active');
  assert.equal(await collectKeepaliveState('instabox-keepalive', run('inactive\n')), 'inactive');
  assert.equal(
    await collectKeepaliveState('instabox-keepalive', async () => {
      throw new Error('systemctl not found');
    }),
    'unknown',
  );
});
