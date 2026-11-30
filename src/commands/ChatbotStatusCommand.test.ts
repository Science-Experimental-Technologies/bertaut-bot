import assert from 'node:assert/strict';
import test from 'node:test';
import { BotConfig } from '../config/BotConfig';
import { ChatbotStatusRuntime, buildChatbotStatusEmbed } from './ChatbotStatusCommand';

const runtime: ChatbotStatusRuntime = {
  enabled: true,
  inFlight: false,
  lastAttemptAt: 1_700_000_000_000,
  lastReplyAt: 1_700_000_003_000,
  replies: 12,
  errors: 2,
  tier: {
    tiers: [
      'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b',
      'opencode/mimo-v2.6-flash-free',
      'openai-fast',
    ],
    lastTier: 'opencode/mimo-v2.6-flash-free',
    lastLatencyMs: 1_234,
    successes: 11,
    rateLimits: 3,
  },
};

function config(env: NodeJS.ProcessEnv = {}): BotConfig {
  return new BotConfig({
    DISCORD_TOKEN: 'test-token',
    CLIENT_ID: 'test-client',
    POKOWI_PROVIDER: 'opencode',
    POKOWI_MODEL: 'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b',
    POKOWI_OPENCODE_FALLBACK_MODEL: 'opencode/mimo-v2.6-flash-free',
    POKOWI_FALLBACK_PROVIDER: 'pollinations',
    POKOWI_FALLBACK_MODEL: 'openai-fast',
    POKOWI_COOLDOWN_MS: '10000',
    POKOWI_PREFIX: 'Pokowi',
    POKOWI_CHANNEL_ID: '1520347001043157062',
    ...env,
  });
}

function fieldValues(embed: ReturnType<typeof buildChatbotStatusEmbed>): string {
  const fields = embed.data.fields ?? [];
  return fields.map((field) => `${field.name}: ${field.value}`).join('\n');
}

test('shows provider, model chain and cooldown', () => {
  const text = fieldValues(buildChatbotStatusEmbed(config(), runtime, 1_700_000_010_000));

  assert.match(text, /opencode/);
  assert.match(text, /nvidia\/nvidia\/nemotron-3\.5-lightning-30b-a3b/);
  assert.match(text, /opencode\/mimo-v2\.6-flash-free/);
  assert.match(text, /openai-fast/);
  assert.match(text, /10 detik/);
});

test('reports the tier that answered last and the rate-limit count', () => {
  const text = fieldValues(buildChatbotStatusEmbed(config(), runtime, 1_700_000_010_000));

  assert.match(text, /opencode\/mimo-v2\.6-flash-free/);
  assert.match(text, /1234 ms/);
  assert.match(text, /3/);
});

test('marks the chatbot as inactive when disabled', () => {
  const text = fieldValues(
    buildChatbotStatusEmbed(
      config({ POKOWI_ENABLED: '0' }),
      { ...runtime, enabled: false },
      1_700_000_010_000,
    ),
  );

  assert.match(text, /Nonaktif/);
});

test('shows pollinations when no opencode tier is configured', () => {
  const pollinationsRuntime: ChatbotStatusRuntime = { ...runtime, tier: null };
  const text = fieldValues(
    buildChatbotStatusEmbed(
      config({ POKOWI_PROVIDER: 'pollinations' }),
      pollinationsRuntime,
      1_700_000_010_000,
    ),
  );

  assert.match(text, /pollinations/);
  assert.match(text, /openai-fast/);
});
