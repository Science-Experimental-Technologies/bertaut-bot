import assert from 'node:assert/strict';
import test from 'node:test';
import { Events, type Message } from 'discord.js';
import { Listener } from '@sapphire/framework';
import { MessageCreateListener, runMessageCreate } from './message-create';

test('meneruskan pesan ke layanan Bertaut', async () => {
  const message = { id: 'msg-1' } as unknown as Message;
  const received: Message[] = [];

  await runMessageCreate(
    {
      bertaut: {
        async handleMessage(value) {
          received.push(value);
        },
      },
    },
    message,
  );

  assert.equal(received.length, 1);
  assert.equal(received[0], message);
});

test('listener mendengarkan MessageCreate', () => {
  const listener = new MessageCreateListener(
    {
      name: 'message-create',
      path: '',
      root: '',
      store: 'listeners',
    } as unknown as Listener.LoaderContext,
    {},
  );

  assert.equal(listener.event, Events.MessageCreate);
});
