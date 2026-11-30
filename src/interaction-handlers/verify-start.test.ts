import assert from 'node:assert/strict';
import test from 'node:test';
import type { ButtonInteraction } from 'discord.js';
import { runVerifyStart } from './verify-start';

test('runVerifyStart meneruskan interaction ke verification.handle sekali', async () => {
  const interaction = { customId: 'verify_start' } as unknown as ButtonInteraction;
  const received: ButtonInteraction[] = [];
  const deps = {
    verification: {
      async handle(value: ButtonInteraction): Promise<void> {
        received.push(value);
      },
    },
  };

  const result = await runVerifyStart(deps, interaction);

  assert.equal(result, undefined);
  assert.equal(received.length, 1);
  assert.equal(received[0], interaction);
});
