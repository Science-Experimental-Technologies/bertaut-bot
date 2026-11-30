import assert from 'node:assert/strict';
import test from 'node:test';
import { Events } from 'discord.js';
import { Listener } from '@sapphire/framework';
import { ChannelDeleteListener, runChannelDelete } from './channel-delete';

test('meneruskan id channel ke TicketService', async () => {
  const received: string[] = [];

  await runChannelDelete(
    {
      tickets: {
        async handleChannelDelete(channelId) {
          received.push(channelId);
        },
      },
    },
    'channel-1',
  );

  assert.deepEqual(received, ['channel-1']);
});

test('listener mendengarkan ChannelDelete', () => {
  const listener = new ChannelDeleteListener(
    {
      name: 'channel-delete',
      path: '',
      root: '',
      store: 'listeners',
    } as unknown as Listener.LoaderContext,
    {},
  );

  assert.equal(listener.event, Events.ChannelDelete);
});
