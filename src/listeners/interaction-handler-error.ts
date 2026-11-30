import { Listener } from '@sapphire/framework';
import type { InteractionHandlerError } from '@sapphire/framework';
import { respondWithGenericError } from '../shared/interaction-errors';

export class InteractionHandlerErrorListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: 'interactionHandlerError' });
  }

  async run(error: unknown, payload: InteractionHandlerError): Promise<void> {
    const interaction = payload.interaction;

    this.container.logger.error(
      `Interaction handler ${payload.handler.name} gagal`,
      { handler: payload.handler.name, guildId: interaction.guildId },
      error,
    );

    if (interaction.isRepliable()) {
      await respondWithGenericError(interaction);
    }
  }
}
