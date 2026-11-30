import assert from 'node:assert/strict';
import test from 'node:test';
import { SlashCommandBuilder, type Interaction } from 'discord.js';
import { InteractionRouter } from '../core/InteractionRouter';
import type { TicketService } from '../services/TicketService';
import type { VerificationService } from '../services/VerificationService';
import type { BotCommand } from './BotCommand';

const BERTAUT_ROLE_ID = '1520346967874473995';

function makeRouter(): InteractionRouter {
  return new InteractionRouter({} as TicketService, {} as VerificationService, BERTAUT_ROLE_ID);
}

function makeInteraction(roleIds: string[]) {
  const replies: Array<{ content?: string }> = [];
  const interaction = {
    isChatInputCommand: () => true,
    isButton: () => false,
    isRepliable: () => true,
    commandName: 'ping',
    member: {
      roles: { cache: new Map(roleIds.map((id) => [id, { id }])) },
    },
    reply: async (payload: { content?: string }) => {
      replies.push(payload);
    },
    deferred: false,
    replied: false,
  };

  return { interaction: interaction as unknown as Interaction, replies };
}

function makeCommand(onExecute: () => void): BotCommand {
  return {
    data: new SlashCommandBuilder().setName('ping').setDescription('Ping'),
    execute: async () => {
      onExecute();
    },
  };
}

test('refuses a slash command from a member without the Bertaut role', async () => {
  let executed = 0;
  const router = makeRouter();
  router.register(
    makeCommand(() => {
      executed += 1;
    }),
  );
  const { interaction, replies } = makeInteraction([]);

  await router.handle(interaction);

  assert.equal(executed, 0);
  assert.equal(replies.length, 1);
  assert.match(String(replies[0].content), /Bertaut/);
});

test('runs a slash command for a member with the Bertaut role', async () => {
  let executed = 0;
  const router = makeRouter();
  router.register(
    makeCommand(() => {
      executed += 1;
    }),
  );
  const { interaction, replies } = makeInteraction([BERTAUT_ROLE_ID]);

  await router.handle(interaction);

  assert.equal(executed, 1);
  assert.equal(replies.length, 0);
});
