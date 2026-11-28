import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { OpenCodeCliClient } from './OpenCodeCliClient';
import { RateLimitError } from './OpenAICompatibleClient';

const fixture = path.join(__dirname, 'test-fixtures', 'fake-opencode.cjs');

function createClient(mode: string): OpenCodeCliClient {
  return new OpenCodeCliClient({
    bin: process.execPath,
    binArgs: [fixture],
    proxyUrl: 'http://127.0.0.1:41987',
    env: { FAKE_OPENCODE_MODE: mode },
    timeoutMs: 10_000,
  });
}

const request = {
  model: 'opencode/deepseek-v4.1-flash-free#high',
  messages: [
    { role: 'system' as const, content: 'Kamu Pokowi.' },
    { role: 'user' as const, content: 'Halo Pokowi' },
  ],
  maxTokens: 100,
  temperature: 0.8,
};

test('returns assistant text from OpenCode JSONL output', async () => {
  const text = await createClient('ok').complete(request);

  assert.equal(text, 'Halo dari fake');
});

test('throws RateLimitError when OpenCode reports a free-limit event', async () => {
  await assert.rejects(createClient('limit').complete(request), (error: unknown) => {
    assert.ok(error instanceof RateLimitError);
    assert.equal(error.status, 429);
    return true;
  });
});

test('throws when OpenCode exits without any text', async () => {
  await assert.rejects(createClient('empty').complete(request), /tanpa teks/i);
});
