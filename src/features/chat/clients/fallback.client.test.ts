import assert from 'node:assert/strict';
import test from 'node:test';
import { FallbackChatClient } from './fallback.client';
import { ChatCompletionClient, CompletionRequest, RateLimitError } from '../types';

const request: CompletionRequest = { model: 'x', messages: [], maxTokens: 16, temperature: 0 };

test('fallback hanya pada RateLimitError', async () => {
  const failing = {
    complete: async () => {
      throw new RateLimitError(429, 'limit');
    },
  } satisfies ChatCompletionClient;
  const second = { complete: async () => 'ok' } satisfies ChatCompletionClient;
  const client = new FallbackChatClient([
    { client: failing, model: 'a' },
    { client: second, model: 'b' },
  ]);

  assert.equal(await client.complete(request), 'ok');
  assert.equal(client.getStats().lastTier, 'b');
  assert.equal(client.getStats().rateLimits, 1);
});

test('error non rate-limit tidak di-fallback', async () => {
  const failing = {
    complete: async () => {
      throw new Error('boom');
    },
  } satisfies ChatCompletionClient;
  const second = { complete: async () => 'ok' } satisfies ChatCompletionClient;
  const client = new FallbackChatClient([
    { client: failing, model: 'a' },
    { client: second, model: 'b' },
  ]);

  await assert.rejects(() => client.complete(request), /boom/);
});
