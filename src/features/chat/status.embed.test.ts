import assert from 'node:assert/strict';
import test from 'node:test';
import { BotConfig } from '../../config/BotConfig';
import { buildChatbotStatusEmbed, ChatbotStatusRuntime } from './status.embed';

const config = new BotConfig({
  DISCORD_TOKEN: 'test-token',
  CLIENT_ID: 'test-client',
  BERTAUT_PROVIDER: 'opencode',
  BERTAUT_MODEL: 'nvidia/stepfun-ai/step-5-preview',
  BERTAUT_OPENCODE_FALLBACK_MODEL: 'opencode/mimo-v2.6-flash-free',
  BERTAUT_FALLBACK_PROVIDER: 'pollinations',
  BERTAUT_FALLBACK_MODEL: 'openai-fast',
});

function runtime(overrides: Partial<ChatbotStatusRuntime> = {}): ChatbotStatusRuntime {
  return {
    enabled: true,
    inFlight: false,
    lastAttemptAt: 0,
    lastReplyAt: 0,
    replies: 4,
    errors: 0,
    tier: null,
    ...overrides,
  };
}

test('embed menampilkan tier terakhir dan hitungan error', () => {
  const embed = buildChatbotStatusEmbed(
    config,
    runtime({
      tier: {
        tiers: 3,
        lastTier: 'nvidia/stepfun-ai/step-5-preview',
        lastLatencyMs: 4200,
        successes: 4,
        rateLimits: 0,
      },
    }),
    1_795_900_000_000,
  );
  const values = (embed.toJSON().fields ?? []).map((field) => field.value).join('\n');

  assert.match(values, /nvidia\/stepfun-ai\/step-5-preview/);
  assert.match(values, /error 0/);
  assert.match(embed.toJSON().title ?? '', /Status Chatbot Riski/);
});

test('embed menandai chatbot nonaktif', () => {
  const embed = buildChatbotStatusEmbed(config, runtime({ enabled: false }), 1_795_900_000_000);
  const values = (embed.toJSON().fields ?? []).map((field) => field.value).join('\n');

  assert.match(values, /Nonaktif/);
});
