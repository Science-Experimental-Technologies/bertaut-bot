import { Listener } from '@sapphire/framework';
import type { ChatInputCommandErrorPayload } from '@sapphire/framework';
import { respondWithGenericError } from '../shared/interaction-errors';

/**
 * Sapphire's CoreChatInputCommandError listener already logs the error;
 * this listener only sends a user-facing reply.
 */
export class ChatInputCommandErrorListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: 'chatInputCommandError' });
  }

  async run(_error: unknown, payload: ChatInputCommandErrorPayload): Promise<void> {
    await respondWithGenericError(payload.interaction);
  }
}
