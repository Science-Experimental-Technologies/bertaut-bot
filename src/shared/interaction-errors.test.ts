import assert from 'node:assert/strict';
import test from 'node:test';
import { MessageFlags } from 'discord.js';
import { GENERIC_ERROR_MESSAGE, respondWithGenericError } from './interaction-errors';

function makeInteraction(options: { replied?: boolean; deferred?: boolean; failReply?: boolean }) {
  const calls: Array<{ method: string; content: string; flags?: MessageFlags }> = [];
  const record = (method: string) => async (payload: { content: string; flags?: MessageFlags }) => {
    if (options.failReply) {
      throw new Error('interaction expired');
    }

    calls.push({ method, ...payload });
  };

  return {
    calls,
    interaction: {
      replied: options.replied ?? false,
      deferred: options.deferred ?? false,
      reply: record('reply'),
      followUp: record('followUp'),
      editReply: record('editReply'),
    },
  };
}

test('membalas ephemeral saat interaksi belum dijawab', async () => {
  const { calls, interaction } = makeInteraction({});

  await respondWithGenericError(interaction);

  assert.deepEqual(calls, [
    { method: 'reply', content: GENERIC_ERROR_MESSAGE, flags: MessageFlags.Ephemeral },
  ]);
});

test('memakai editReply saat interaksi sudah deferred', async () => {
  const { calls, interaction } = makeInteraction({ deferred: true });

  await respondWithGenericError(interaction);

  assert.deepEqual(calls, [{ method: 'editReply', content: GENERIC_ERROR_MESSAGE }]);
});

test('memakai followUp saat interaksi sudah dijawab', async () => {
  const { calls, interaction } = makeInteraction({ replied: true });

  await respondWithGenericError(interaction);

  assert.deepEqual(calls, [
    { method: 'followUp', content: GENERIC_ERROR_MESSAGE, flags: MessageFlags.Ephemeral },
  ]);
});

test('tidak melempar saat interaksi sudah kedaluwarsa', async () => {
  const { interaction } = makeInteraction({ failReply: true });

  await assert.doesNotReject(() => respondWithGenericError(interaction));
});
