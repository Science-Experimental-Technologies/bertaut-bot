import assert from 'node:assert/strict';
import test from 'node:test';
import type { Client, Guild, Message } from 'discord.js';
import { MessageFlags } from 'discord.js';
import { PanelManager, type PanelPayload } from './panel.manager';
import type { PanelState, PanelStateStore } from '../features/tickets/panel.state';

interface Harness {
  manager: PanelManager;
  calls: { edit: number; send: number; delete: number };
  saved: PanelState[];
  errors: string[];
}

class FakePanel extends PanelManager {
  protected buildPayload(): PanelPayload {
    return { flags: MessageFlags.IsComponentsV2, components: [] };
  }
}

function harness(options: {
  state: PanelState | null;
  existing: boolean;
  sendError?: Error;
}): Harness {
  const calls = { edit: 0, send: 0, delete: 0 };
  const saved: PanelState[] = [];
  const errors: string[] = [];

  const message = {
    id: 'm-old',
    edit: async () => {
      calls.edit += 1;
      return message;
    },
    delete: async () => {
      calls.delete += 1;
      return message;
    },
  } as unknown as Message;

  const channel = {
    id: 'c1',
    isTextBased: () => true,
    messages: {
      fetch: async (id: string) => {
        if (options.existing && id === 'm-old') {
          return message;
        }
        throw new Error('Unknown Message');
      },
    },
    send: async () => {
      calls.send += 1;
      if (options.sendError) {
        throw options.sendError;
      }
      return { id: 'm-new' } as Message;
    },
  };

  const guild = { id: 'g1', channels: { fetch: async () => channel } } as unknown as Guild;
  const client = { guilds: { fetch: async () => guild } } as unknown as Client;
  const state = {
    get: () => options.state,
    set: (value: PanelState) => saved.push(value),
  } as PanelStateStore;
  const logger = { error: (message: string) => errors.push(message) };

  return {
    manager: new FakePanel(
      client,
      { name: 'ticket', guildId: 'g1', channelId: 'c1' },
      state,
      logger,
    ),
    calls,
    saved,
    errors,
  };
}

test('state menunjuk pesan yang masih ada -> edit dan bukan send', async () => {
  const h = harness({ state: { channelId: 'c1', messageId: 'm-old' }, existing: true });

  const message = await h.manager.ensure();

  assert.equal(message.id, 'm-old');
  assert.deepEqual(h.calls, { edit: 1, send: 0, delete: 0 });
  assert.equal(h.saved.length, 0);
});

test('pesan lama hilang -> send dan state disimpan', async () => {
  const h = harness({ state: { channelId: 'c1', messageId: 'm-gone' }, existing: false });

  const message = await h.manager.ensure();

  assert.equal(message.id, 'm-new');
  assert.equal(h.calls.send, 1);
  assert.deepEqual(h.saved, [{ channelId: 'c1', messageId: 'm-new' }]);
});

test('ensure(true) menghapus pesan lama lalu mengirim ulang', async () => {
  const h = harness({ state: { channelId: 'c1', messageId: 'm-old' }, existing: true });

  const message = await h.manager.ensure(true);

  assert.equal(message.id, 'm-new');
  assert.deepEqual(h.calls, { edit: 0, send: 1, delete: 1 });
  assert.deepEqual(h.saved, [{ channelId: 'c1', messageId: 'm-new' }]);
});

test('channel.send gagal -> error dilog dan state tidak berubah', async () => {
  const h = harness({
    state: null,
    existing: false,
    sendError: new Error('Missing Permissions'),
  });

  await assert.rejects(() => h.manager.ensure(), /Missing Permissions/);

  assert.equal(h.saved.length, 0);
  assert.equal(h.errors.length, 1);
});
