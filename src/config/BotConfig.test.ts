import assert from 'node:assert/strict';
import test from 'node:test';
import { BotConfig } from './BotConfig';

const base = (extra: Record<string, string> = {}) => ({
  DISCORD_TOKEN: 'test-token',
  CLIENT_ID: 'test-client',
  ...extra,
});

test('an empty BERTAUT_OPENCODE_PROXY means no proxy', () => {
  const config = new BotConfig(base({ BERTAUT_OPENCODE_PROXY: '' }));

  assert.equal(config.bertautOpenCodeProxy, '');
});

test('an unset BERTAUT_OPENCODE_PROXY keeps the local openhop default', () => {
  const config = new BotConfig(base());

  assert.equal(config.bertautOpenCodeProxy, 'http://127.0.0.1:41987');
});

test('opencode agent defaults to bertaut and can be overridden', () => {
  assert.equal(new BotConfig(base()).bertautOpenCodeAgent, 'bertaut');
  assert.equal(
    new BotConfig(base({ BERTAUT_OPENCODE_AGENT: 'lain' })).bertautOpenCodeAgent,
    'lain',
  );
});

test('opencode console fallback model is empty by default and can be set', () => {
  assert.equal(new BotConfig(base()).bertautOpenCodeFallbackModel, '');
  assert.equal(
    new BotConfig(base({ BERTAUT_OPENCODE_FALLBACK_MODEL: 'opencode/mimo-v2.6-flash-free' }))
      .bertautOpenCodeFallbackModel,
    'opencode/mimo-v2.6-flash-free',
  );
});

test('fallback defaults to pollinations and can be disabled', () => {
  assert.equal(new BotConfig(base()).bertautFallbackProvider, 'pollinations');
  assert.equal(
    new BotConfig(base({ BERTAUT_FALLBACK_PROVIDER: 'none' })).bertautFallbackProvider,
    'none',
  );
});

test('fallback model defaults to openai-fast and can be overridden', () => {
  assert.equal(new BotConfig(base()).bertautFallbackModel, 'openai-fast');
  assert.equal(
    new BotConfig(base({ BERTAUT_FALLBACK_MODEL: 'openai' })).bertautFallbackModel,
    'openai',
  );
});

test('trigger default is Riski and can be overridden', () => {
  assert.equal(new BotConfig(base()).bertautPrefix, 'Riski');
  assert.equal(new BotConfig(base({ BERTAUT_PREFIX: 'Lain' })).bertautPrefix, 'Lain');
});
