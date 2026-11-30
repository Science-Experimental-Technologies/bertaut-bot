import assert from 'node:assert/strict';
import test from 'node:test';
import { BotConfig } from './BotConfig';

const base = (extra: Record<string, string> = {}) => ({
  DISCORD_TOKEN: 'test-token',
  CLIENT_ID: 'test-client',
  ...extra,
});

test('an empty POKOWI_OPENCODE_PROXY means no proxy', () => {
  const config = new BotConfig(base({ POKOWI_OPENCODE_PROXY: '' }));

  assert.equal(config.pokowiOpenCodeProxy, '');
});

test('an unset POKOWI_OPENCODE_PROXY keeps the local openhop default', () => {
  const config = new BotConfig(base());

  assert.equal(config.pokowiOpenCodeProxy, 'http://127.0.0.1:41987');
});

test('opencode agent defaults to pokowi and can be overridden', () => {
  assert.equal(new BotConfig(base()).pokowiOpenCodeAgent, 'pokowi');
  assert.equal(new BotConfig(base({ POKOWI_OPENCODE_AGENT: 'lain' })).pokowiOpenCodeAgent, 'lain');
});

test('opencode console fallback model is empty by default and can be set', () => {
  assert.equal(new BotConfig(base()).pokowiOpenCodeFallbackModel, '');
  assert.equal(
    new BotConfig(base({ POKOWI_OPENCODE_FALLBACK_MODEL: 'opencode/mimo-v2.6-flash-free' }))
      .pokowiOpenCodeFallbackModel,
    'opencode/mimo-v2.6-flash-free',
  );
});

test('fallback defaults to pollinations and can be disabled', () => {
  assert.equal(new BotConfig(base()).pokowiFallbackProvider, 'pollinations');
  assert.equal(
    new BotConfig(base({ POKOWI_FALLBACK_PROVIDER: 'none' })).pokowiFallbackProvider,
    'none',
  );
});

test('fallback model defaults to openai-fast and can be overridden', () => {
  assert.equal(new BotConfig(base()).pokowiFallbackModel, 'openai-fast');
  assert.equal(
    new BotConfig(base({ POKOWI_FALLBACK_MODEL: 'openai' })).pokowiFallbackModel,
    'openai',
  );
});
