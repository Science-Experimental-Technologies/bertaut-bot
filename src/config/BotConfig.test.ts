import assert from 'node:assert/strict';
import test from 'node:test';
import { BotConfig } from './BotConfig';

test('an empty POKOWI_OPENCODE_PROXY means no proxy', () => {
  const config = new BotConfig({ POKOWI_OPENCODE_PROXY: '' });

  assert.equal(config.pokowiOpenCodeProxy, '');
});

test('an unset POKOWI_OPENCODE_PROXY keeps the local openhop default', () => {
  const config = new BotConfig({});

  assert.equal(config.pokowiOpenCodeProxy, 'http://127.0.0.1:41987');
});

test('opencode agent defaults to pokowi and can be overridden', () => {
  assert.equal(new BotConfig({}).pokowiOpenCodeAgent, 'pokowi');
  assert.equal(new BotConfig({ POKOWI_OPENCODE_AGENT: 'lain' }).pokowiOpenCodeAgent, 'lain');
});

test('opencode console fallback model is empty by default and can be set', () => {
  assert.equal(new BotConfig({}).pokowiOpenCodeFallbackModel, '');
  assert.equal(
    new BotConfig({ POKOWI_OPENCODE_FALLBACK_MODEL: 'opencode/mimo-v2.6-flash-free' })
      .pokowiOpenCodeFallbackModel,
    'opencode/mimo-v2.6-flash-free',
  );
});

test('fallback defaults to pollinations and can be disabled', () => {
  assert.equal(new BotConfig({}).pokowiFallbackProvider, 'pollinations');
  assert.equal(
    new BotConfig({ POKOWI_FALLBACK_PROVIDER: 'none' }).pokowiFallbackProvider,
    'none',
  );
});

test('fallback model defaults to openai-fast and can be overridden', () => {
  assert.equal(new BotConfig({}).pokowiFallbackModel, 'openai-fast');
  assert.equal(
    new BotConfig({ POKOWI_FALLBACK_MODEL: 'openai' }).pokowiFallbackModel,
    'openai',
  );
});
