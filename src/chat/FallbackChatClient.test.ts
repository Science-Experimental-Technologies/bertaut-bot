import assert from 'node:assert/strict';
import test from 'node:test';
import { FallbackChatClient } from './FallbackChatClient';
import { ChatCompletionClient, CompletionRequest, RateLimitError } from './OpenAICompatibleClient';

const request: CompletionRequest = {
  model: 'opencode/mimo-v2.6-flash-free',
  messages: [{ role: 'user', content: 'Halo' }],
  maxTokens: 100,
  temperature: 0.8,
};

function stub(answer: string | Error, seen: string[]): ChatCompletionClient {
  return {
    async complete(req) {
      seen.push(req.model);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

test('uses the primary answer when it succeeds', async () => {
  const seen: string[] = [];
  const client = new FallbackChatClient(stub('utama', seen), stub('cadangan', seen), 'openai-fast');
  assert.equal(await client.complete(request), 'utama');
  assert.deepEqual(seen, ['opencode/mimo-v2.6-flash-free']);
});

test('falls back to the fallback model on RateLimitError', async () => {
  const seen: string[] = [];
  const client = new FallbackChatClient(
    stub(new RateLimitError(429, 'limit'), seen),
    stub('cadangan', seen),
    'openai-fast',
  );
  assert.equal(await client.complete(request), 'cadangan');
  assert.deepEqual(seen, ['opencode/mimo-v2.6-flash-free', 'openai-fast']);
});

test('rethrows non-rate-limit errors without calling the fallback', async () => {
  const seen: string[] = [];
  const client = new FallbackChatClient(
    stub(new Error('boom'), seen),
    stub('cadangan', seen),
    'openai-fast',
  );
  await assert.rejects(client.complete(request), /boom/);
  assert.deepEqual(seen, ['opencode/mimo-v2.6-flash-free']);
});
