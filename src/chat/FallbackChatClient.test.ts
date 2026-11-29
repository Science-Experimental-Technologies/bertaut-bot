import assert from 'node:assert/strict';
import test from 'node:test';
import { ChatTier, FallbackChatClient } from './FallbackChatClient';
import { ChatCompletionClient, CompletionRequest, RateLimitError } from './OpenAICompatibleClient';

const request: CompletionRequest = {
  model: 'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b',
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

test('uses the first tier when it succeeds', async () => {
  const seen: string[] = [];
  const tiers: ChatTier[] = [
    { client: stub('utama', seen), model: 'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b' },
    { client: stub('cadangan', seen), model: 'openai-fast' },
  ];

  assert.equal(await new FallbackChatClient(tiers).complete(request), 'utama');
  assert.deepEqual(seen, ['nvidia/nvidia/nemotron-3.5-lightning-30b-a3b']);
});

test('moves to the next tier on RateLimitError', async () => {
  const seen: string[] = [];
  const tiers: ChatTier[] = [
    { client: stub(new RateLimitError(429, 'limit'), seen), model: 'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b' },
    { client: stub('console', seen), model: 'opencode/mimo-v2.6-flash-free' },
    { client: stub('pollinations', seen), model: 'openai-fast' },
  ];

  assert.equal(await new FallbackChatClient(tiers).complete(request), 'console');
  assert.deepEqual(seen, ['nvidia/nvidia/nemotron-3.5-lightning-30b-a3b', 'opencode/mimo-v2.6-flash-free']);
});

test('walks the whole chain when every tier is rate limited', async () => {
  const seen: string[] = [];
  const tiers: ChatTier[] = [
    { client: stub(new RateLimitError(429, 'limit'), seen), model: 'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b' },
    { client: stub(new RateLimitError(429, 'limit'), seen), model: 'opencode/mimo-v2.6-flash-free' },
    { client: stub('pollinations', seen), model: 'openai-fast' },
  ];

  assert.equal(await new FallbackChatClient(tiers).complete(request), 'pollinations');
  assert.deepEqual(seen, [
    'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b',
    'opencode/mimo-v2.6-flash-free',
    'openai-fast',
  ]);
});

test('rethrows non-rate-limit errors without trying later tiers', async () => {
  const seen: string[] = [];
  const tiers: ChatTier[] = [
    { client: stub(new Error('boom'), seen), model: 'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b' },
    { client: stub('cadangan', seen), model: 'openai-fast' },
  ];

  await assert.rejects(new FallbackChatClient(tiers).complete(request), /boom/);
  assert.deepEqual(seen, ['nvidia/nvidia/nemotron-3.5-lightning-30b-a3b']);
});

test('throws the last RateLimitError when every tier is rate limited', async () => {
  const seen: string[] = [];
  const tiers: ChatTier[] = [
    { client: stub(new RateLimitError(429, 'satu'), seen), model: 'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b' },
    { client: stub(new RateLimitError(429, 'dua'), seen), model: 'openai-fast' },
  ];

  await assert.rejects(new FallbackChatClient(tiers).complete(request), /dua/);
});
