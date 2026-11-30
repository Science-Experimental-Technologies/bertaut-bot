import { Events, Listener } from '@sapphire/framework';
import type { ChatInputCommandDeniedPayload, UserError } from '@sapphire/framework';
import { MessageFlags } from 'discord.js';
import { replyEphemeral } from '../shared/reply';

export interface DeniedTarget {
  replied: boolean;
  deferred: boolean;
  reply(payload: { content: string; flags: MessageFlags.Ephemeral }): Promise<unknown>;
}

export async function runChatInputCommandDenied(
  error: UserError,
  interaction: DeniedTarget,
): Promise<void> {
  if (interaction.replied || interaction.deferred) {
    return;
  }

  try {
    await replyEphemeral(interaction, error.message || '❌ Command ini tidak bisa dijalankan.');
  } catch {
    // Interaksi bisa kedaluwarsa sebelum balasan sempat dikirim.
  }
}

export class ChatInputCommandDeniedListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.ChatInputCommandDenied });
  }

  async run(error: UserError, payload: ChatInputCommandDeniedPayload): Promise<void> {
    await runChatInputCommandDenied(error, payload.interaction);
  }
}
