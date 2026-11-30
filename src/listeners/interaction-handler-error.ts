import { Listener } from '@sapphire/framework';
import type { InteractionHandlerError } from '@sapphire/framework';
import { respondWithGenericError } from '../shared/interaction-errors';

/**
 * Sapphire's CoreInteractionHandlerError listener already logs the error;
 * this listener only sends a user-facing reply.
 */
export class InteractionHandlerErrorListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: 'interactionHandlerError' });
  }

  async run(_error: unknown, payload: InteractionHandlerError): Promise<void> {
    const interaction = payload.interaction;

    if (interaction.isRepliable()) {
      await respondWithGenericError(interaction);
    }
  }
}
