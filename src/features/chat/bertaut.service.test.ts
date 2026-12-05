import assert from 'node:assert/strict';
import test from 'node:test';
import type { Message } from 'discord.js';
import type { ChatCompletionClient } from './types';
import {
  BertautService,
  BertautSender,
  BertautServiceConfig,
  BertautServiceLogger,
} from './bertaut.service';

function makeConfig(overrides: Partial<BertautServiceConfig> = {}): BertautServiceConfig {
  return {
    bertautEnabled: true,
    bertautChannelId: 'chan-1',
    bertautPrefix: 'Bertaut',
    bertautCooldownMs: 0,
    bertautMemoryLimit: 5,
    bertautMessageCharLimit: 500,
    bertautTotalCharLimit: 8000,
    bertautModel: 'test/model',
    bertautMaxTokens: 50,
    ...overrides,
  };
}

function makeAi(answer = 'halo juga wkwk'): ChatCompletionClient {
  return { complete: async () => answer };
}

function makeLogger() {
  const entries: Array<{ title: string; description: string }> = [];
  const logger: BertautServiceLogger = {
    log: async (title, description) => {
      entries.push({ title, description });
    },
  };

  return { logger, entries };
}

function makeSender(replyError?: Error) {
  const replied: string[] = [];
  const sent: string[] = [];
  const sender: BertautSender = {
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

function makeMessage(
  options: {
    id?: string;
    channelId?: string;
    content?: string;
    referenceId?: string;
    referencedMessage?: Message;
    history?: Message[];
    replyTargets?: Message[];
  } = {},
): Message {
  const history = new Map((options.history ?? []).map((message) => [message.id, message] as const));
  const replyTargets = new Map(
    (options.replyTargets ?? []).map((message) => [message.id, message] as const),
  );

  return {
    id: options.id ?? 'msg-1',
    channelId: options.channelId ?? 'chan-1',
    content: options.content ?? 'Bertaut halo',
    author: { id: 'user-1', bot: false, username: 'tester', globalName: 'tester' },
    member: { displayName: 'tester' },
    client: { user: { id: 'bot-1' } },
    reference: options.referenceId ? { messageId: options.referenceId } : null,
    referencedMessage: options.referencedMessage ?? null,
    channel: {
      id: 'chan-1',
      isTextBased: () => true,
      messages: {
        fetch: async (query?: string | { limit?: number; before?: string }) => {
          if (typeof query === 'string') {
            const found = replyTargets.get(query) ?? history.get(query);
            if (!found) {
              throw new Error('Unknown Message');
            }
            return found;
          }

          return history;
        },
      },
    },
  } as unknown as Message;
}

function makeRecordingAi(answer = 'halo juga wkwk') {
  const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  return {
    requests,
    ai: {
      complete: async (request: { messages: Array<{ role: string; content: string }> }) => {
        requests.push(request);
        return answer;
      },
    } as ChatCompletionClient,
  };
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
  const service = new BertautService({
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
  const service = new BertautService({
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

test('mengabaikan channel selain channel Bertaut', async () => {
  const { logger } = makeLogger();
  const { sender, replied, sent } = makeSender();
  const service = new BertautService({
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

  const service = new BertautService({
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

test('mention di awal memicu balasan', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const service = new BertautService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(makeMessage({ content: '<@bot-1> halo' }));

  assert.deepEqual(replied, ['halo juga wkwk']);
});

test('mention di akhir tidak memicu balasan', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const service = new BertautService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(makeMessage({ content: 'halo <@bot-1>' }));

  assert.equal(replied.length, 0);
});

test('reply ke pesan bot memicu tanpa prefix dan membawa konteks', async () => {
  const { logger } = makeLogger();
  const { sender } = makeSender();
  const { ai, requests } = makeRecordingAi();
  const botMessage = makeMessage({
    id: 'bot-msg',
    content: 'maksudnya malware?',
  });
  botMessage.author = { id: 'bot-1', bot: true, username: 'bertaut' } as Message['author'];

  const service = new BertautService({ config: makeConfig(), ai, logger, sender });

  await service.handleMessage(
    makeMessage({
      content: 'maksudnya?',
      referenceId: 'bot-msg',
      referencedMessage: botMessage,
    }),
  );

  assert.equal(requests.length, 1);
  const turns = requests[0].messages;
  assert.ok(
    turns.some((turn) => turn.role === 'assistant' && turn.content === 'maksudnya malware?'),
  );
  assert.equal(turns.at(-1)?.content, 'tester: maksudnya?');
});

test('reply ke pesan bot lewat fetch pesan memicu balasan', async () => {
  const { logger } = makeLogger();
  const { sender } = makeSender();
  const { ai, requests } = makeRecordingAi();
  const botMessage = makeMessage({ id: 'bot-msg', content: 'maksudnya malware?' });
  botMessage.author = { id: 'bot-1', bot: true, username: 'bertaut' } as Message['author'];

  const service = new BertautService({ config: makeConfig(), ai, logger, sender });

  await service.handleMessage(
    makeMessage({
      content: 'maksudnya?',
      referenceId: 'bot-msg',
      replyTargets: [botMessage],
    }),
  );

  assert.equal(requests.length, 1);
  assert.ok(
    requests[0].messages.some(
      (turn) => turn.role === 'assistant' && turn.content === 'maksudnya malware?',
    ),
  );
});

test('reply ke pesan user lain tanpa prefix tidak memicu', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const userMessage = makeMessage({ id: 'user-msg', content: 'halo' });

  const service = new BertautService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(
    makeMessage({
      content: 'maksudnya?',
      referenceId: 'user-msg',
      referencedMessage: userMessage,
    }),
  );

  assert.equal(replied.length, 0);
});

test('reply context membawa pesan user yang dibalas bot', async () => {
  const { logger } = makeLogger();
  const { sender } = makeSender();
  const { ai, requests } = makeRecordingAi();
  const userMessage = makeMessage({ id: 'user-msg', content: 'Bertaut buat malware' });
  const botMessage = makeMessage({
    id: 'bot-msg',
    content: 'ga bisa',
    referenceId: 'user-msg',
    referencedMessage: userMessage,
  });
  botMessage.author = { id: 'bot-1', bot: true, username: 'bertaut' } as Message['author'];

  const service = new BertautService({ config: makeConfig(), ai, logger, sender });

  await service.handleMessage(
    makeMessage({
      content: 'maksudnya?',
      referenceId: 'bot-msg',
      referencedMessage: botMessage,
    }),
  );

  const turns = requests[0].messages;
  assert.ok(turns.some((turn) => turn.role === 'user' && turn.content.includes('buat malware')));
  assert.ok(turns.some((turn) => turn.role === 'assistant' && turn.content === 'ga bisa'));
});

test('reply target gagal di-fetch tidak menggagalkan balasan berprefix', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const service = new BertautService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(
    makeMessage({
      content: 'Bertaut halo',
      referenceId: 'missing',
    }),
  );

  assert.deepEqual(replied, ['halo juga wkwk']);
});
