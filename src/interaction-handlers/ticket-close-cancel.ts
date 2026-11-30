import { InteractionHandler } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { ids } from '../shared/ids';
import { updateEphemeral } from '../shared/reply';
import { ButtonHandler } from '../core/button.handler';

export function runTicketCloseCancel(interaction: ButtonInteraction): Promise<void> {
  return updateEphemeral(interaction, 'Dibatalkan.');
}

export class TicketCloseCancelHandler extends ButtonHandler {
  public constructor(
    context: InteractionHandler.LoaderContext,
    _options: InteractionHandler.Options,
  ) {
    super(context, ids.ticketCloseCancel);
  }

  public override run(interaction: ButtonInteraction): Promise<void> {
    return runTicketCloseCancel(interaction);
  }
}
