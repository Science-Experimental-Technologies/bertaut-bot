import assert from 'node:assert/strict';
import test from 'node:test';
import type { Message } from 'discord.js';
import type { ChatCompletionClient } from './types';
import {
  PokowiService,
  PokowiSender,
  PokowiServiceConfig,
  PokowiServiceLogger,
} from './pokowi.service';

function makeConfig(overrides: Partial<PokowiServiceConfig> = {}): PokowiServiceConfig {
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
    ...overrides,
  };
}

function makeAi(answer = 'halo juga wkwk'): ChatCompletionClient {
  return { complete: async () => answer };
}

function makeLogger() {
  const entries: Array<{ title: string; description: string }> = [];
  const logger: PokowiServiceLogger = {
    log: async (title, description) => {
      entries.push({ title, description });
    },
  };

  return { logger, entries };
}

function makeSender(replyError?: Error) {
  const replied: string[] = [];
  const sent: string[] = [];
  const sender: PokowiSender = {
    replyMessage: async (_message, content) => {
      if (replyError) {
        throw replyError;
      }

      replied.push(content);
    },
    sendMessage: async (_message, content) => {
      sent.push(content);
    },
    sendTyping: async () => {},
    react: async () => {},
  };

  return { sender, replied, sent };
}

function makeMessage(options: { channelId?: string; content?: string } = {}): Message {
  return {
    id: 'msg-1',
    channelId: options.channelId ?? 'chan-1',
    content: options.content ?? 'Pokowi halo',
    author: { id: 'user-1', bot: false, username: 'tester', globalName: 'tester' },
    member: { displayName: 'tester' },
    client: { user: { id: 'bot-1' } },
    channel: {
      id: 'chan-1',
      isTextBased: () => true,
      messages: { fetch: async () => new Map() },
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

test('mengirim satu balasan saat model sukses', async () => {
  const { logger, entries } = makeLogger();
  const { sender, replied, sent } = makeSender();
  const service = new PokowiService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(makeMessage());

  assert.deepEqual(replied, ['halo juga wkwk']);
  assert.equal(sent.length, 0);
  assert.equal(entries.length, 0);
  assert.equal(service.getStatus().replies, 1);
  assert.equal(service.getStatus().errors, 0);
});

test('fallback ke pesan baru saat pesan trigger sudah terhapus', async () => {
  const { logger, entries } = makeLogger();
  const { sender, replied, sent } = makeSender(unknownReferenceError());
  const service = new PokowiService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(makeMessage());

  assert.equal(replied.length, 0);
  assert.deepEqual(sent, ['halo juga wkwk']);
  assert.equal(entries.length, 0);
  assert.equal(service.getStatus().replies, 1);
});

test('mengabaikan channel selain channel Pokowi', async () => {
  const { logger } = makeLogger();
  const { sender, replied, sent } = makeSender();
  const service = new PokowiService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(makeMessage({ channelId: 'chan-2' }));

  assert.equal(replied.length, 0);
  assert.equal(sent.length, 0);
  assert.equal(service.getStatus().replies, 0);
});

test('menjaga indikator typing sampai balasan terkirim', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });

  const { logger } = makeLogger();
  const { sender } = makeSender();
  let typingCalls = 0;
  let finish: (value: string) => void = () => {};
  let typingStarted: () => void = () => {};
  const pending = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const started = new Promise<void>((resolve) => {
    typingStarted = resolve;
  });

  sender.sendTyping = async () => {
    typingCalls += 1;
    typingStarted();
  };

  const service = new PokowiService({
    config: makeConfig(),
    ai: { complete: () => pending },
    logger,
    sender,
  });

  const running = service.handleMessage(makeMessage());

  await started;

  assert.equal(typingCalls, 1);

  t.mock.timers.tick(8000);
  assert.equal(typingCalls, 2);

  finish('halo juga wkwk');
  await running;

  t.mock.timers.tick(30000);
  assert.equal(typingCalls, 2);
});
