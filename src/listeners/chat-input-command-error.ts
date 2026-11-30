import { Listener } from '@sapphire/framework';
import type { ChatInputCommandErrorPayload } from '@sapphire/framework';
import { respondWithGenericError } from '../shared/interaction-errors';

export class ChatInputCommandErrorListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: 'chatInputCommandError' });
  }

  async run(error: unknown, payload: ChatInputCommandErrorPayload): Promise<void> {
    this.container.logger.error(
      `Command /${payload.command.name} gagal dijalankan`,
      { command: payload.command.name, guildId: payload.interaction.guildId },
      error,
    );

    await respondWithGenericError(payload.interaction);
  }
}
