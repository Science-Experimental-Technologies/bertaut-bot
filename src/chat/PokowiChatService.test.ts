import assert from 'node:assert/strict';
import test from 'node:test';
import type { Client, Message } from 'discord.js';
import type { BotConfig } from '../config/BotConfig';
import type { ChatCompletionClient } from './OpenAICompatibleClient';
import type { StaffLogger } from '../services/StaffLogger';
import { PokowiChatService } from './PokowiChatService';

function makeConfig(): BotConfig {
  return {
    pokowiEnabled: true,
    pokowiChannelId: 'chan-1',
    pokowiPrefix: 'Pokowi',
    pokowiCooldownMs: 0,
    pokowiMemoryLimit: 5,
    pokowiMessageCharLimit: 500,
    pokowiTotalCharLimit: 4000,
    pokowiModel: 'test/model',
    pokowiMaxTokens: 50,
  } as unknown as BotConfig;
}

function makeAi(answer = 'halo juga wkwk'): ChatCompletionClient {
  return {
    complete: async () => answer,
  } as unknown as ChatCompletionClient;
}

function makeLogger() {
  const entries: Array<{ title: string; description: string }> = [];
  const logger = {
    log: async (title: string, description: string) => {
      entries.push({ title, description });
    },
  } as unknown as StaffLogger;

  return { logger, entries };
}

function makeMessage(options: {
  replyError?: Error;
  sent: unknown[];
  replied: unknown[];
}): Message {
  const channel = {
    id: 'chan-1',
    isTextBased: () => true,
    sendTyping: async () => {},
    send: async (payload: unknown) => {
      options.sent.push(payload);
      return {};
    },
    messages: {
      fetch: async () => new Map(),
    },
  };

  return {
    id: 'msg-1',
    channelId: 'chan-1',
    content: 'Pokowi halo',
    author: { id: 'user-1', bot: false, username: 'tester', globalName: 'tester' },
    member: { displayName: 'tester' },
    channel,
    react: async () => {},
    reply: async (payload: unknown) => {
      if (options.replyError) {
        throw options.replyError;
      }

      options.replied.push(payload);
      return {};
    },
  } as unknown as Message;
}

function unknownReferenceError(): Error {
  const error = new Error(
    'Invalid Form Body\nmessage_reference[MESSAGE_REFERENCE_UNKNOWN_MESSAGE]: Unknown message',
  );
  Object.assign(error, { code: 50035, status: 400 });
  return error;
}

test('falls back to a plain send when the replied message no longer exists', async () => {
  const sent: unknown[] = [];
  const replied: unknown[] = [];
  const { logger, entries } = makeLogger();
  const service = new PokowiChatService(
    makeConfig(),
    { user: { id: 'bot-1' } } as unknown as Client,
    makeAi(),
    logger,
  );

  await service.handle(
    makeMessage({ replyError: unknownReferenceError(), sent, replied }),
  );

  assert.equal(replied.length, 0);
  assert.equal(sent.length, 1);
  assert.deepEqual((sent[0] as { content: string }).content, 'halo juga wkwk');
  assert.equal(entries.length, 0);
  assert.equal(service.getStatus().replies, 1);
  assert.equal(service.getStatus().errors, 0);
});

test('keeps the typing indicator alive until the answer is sent', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });

  const sent: unknown[] = [];
  const replied: unknown[] = [];
  const { logger } = makeLogger();
  let typingCalls = 0;
  let finish: (value: string) => void = () => {};
  const pending = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const service = new PokowiChatService(
    makeConfig(),
    { user: { id: 'bot-1' } } as unknown as Client,
    { complete: () => pending } as unknown as ChatCompletionClient,
    logger,
  );
  const message = makeMessage({ sent, replied });
  (message.channel as unknown as { sendTyping: () => Promise<void> }).sendTyping =
    async () => {
      typingCalls += 1;
    };

  const running = service.handle(message);

  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }

  assert.equal(typingCalls, 1);

  t.mock.timers.tick(8000);
  assert.equal(typingCalls, 2);

  t.mock.timers.tick(8000);
  assert.equal(typingCalls, 3);

  finish('halo juga wkwk');
  await running;

  t.mock.timers.tick(30000);
  assert.equal(typingCalls, 3);
});

test('reports other reply failures to the staff log', async () => {
  const sent: unknown[] = [];
  const replied: unknown[] = [];
  const { logger, entries } = makeLogger();
  const service = new PokowiChatService(
    makeConfig(),
    { user: { id: 'bot-1' } } as unknown as Client,
    makeAi(),
    logger,
  );

  await service.handle(
    makeMessage({ replyError: new Error('Missing Permissions'), sent, replied }),
  );

  assert.equal(sent.length, 0);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, '⚠️ Pokowi error');
  assert.equal(service.getStatus().errors, 1);
});
