import assert from 'node:assert/strict';
import test from 'node:test';
import { Events, Listener, UserError } from '@sapphire/framework';
import { MessageFlags } from 'discord.js';
import {
  ChatInputCommandDeniedListener,
  runChatInputCommandDenied,
} from './chat-input-command-denied';

test('membalas pesan penolakan secara ephemeral', async () => {
  const calls: Array<{ content: string; flags: MessageFlags }> = [];
  const interaction = {
    replied: false,
    deferred: false,
    async reply(payload: { content: string; flags: MessageFlags }) {
      calls.push(payload);
    },
  };
  const error = new UserError({ identifier: 'StaffOnly', message: 'Role tidak cocok.' });

  await runChatInputCommandDenied(error, interaction);

  assert.deepEqual(calls, [{ content: 'Role tidak cocok.', flags: MessageFlags.Ephemeral }]);
});

test('tidak membalas dua kali saat interaksi sudah dijawab', async () => {
  const calls: unknown[] = [];
  const interaction = {
    replied: true,
    deferred: false,
    async reply(payload: unknown) {
      calls.push(payload);
    },
  };
  const error = new UserError({ identifier: 'StaffOnly', message: 'Role tidak cocok.' });

  await runChatInputCommandDenied(error, interaction);

  assert.equal(calls.length, 0);
});

test('memakai pesan generik saat error tanpa message', async () => {
  const calls: string[] = [];
  const interaction = {
    replied: false,
    deferred: false,
    async reply(payload: { content: string }) {
      calls.push(payload.content);
    },
  };
  const error = new UserError({ identifier: 'Other', message: '' });

  await runChatInputCommandDenied(error, interaction);

  assert.deepEqual(calls, ['❌ Command ini tidak bisa dijalankan.']);
});

test('listener mendengarkan ChatInputCommandDenied', () => {
  const listener = new ChatInputCommandDeniedListener(
    {
      name: 'chat-input-command-denied',
      path: '',
      root: '',
      store: 'listeners',
    } as unknown as Listener.LoaderContext,
    {},
  );

  assert.equal(listener.event, Events.ChatInputCommandDenied);
});
