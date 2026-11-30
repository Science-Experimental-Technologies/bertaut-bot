import assert from 'node:assert/strict';
import test from 'node:test';
import { MessageFlags } from 'discord.js';
import { replyEphemeral, updateEphemeral } from './reply';

test('replyEphemeral membalas ephemeral', async () => {
  const calls: unknown[] = [];
  const interaction = {
    reply: async (payload: unknown) => {
      calls.push(payload);
    },
  };

  await replyEphemeral(interaction as never, 'halo');

  assert.deepEqual(calls, [{ content: 'halo', flags: MessageFlags.Ephemeral }]);
});

test('updateEphemeral mengosongkan embed dan komponen', async () => {
  const calls: unknown[] = [];
  const interaction = {
    update: async (payload: unknown) => {
      calls.push(payload);
    },
  };

  await updateEphemeral(interaction as never, 'selesai');

  assert.deepEqual(calls, [{ content: 'selesai', embeds: [], components: [] }]);
});
