import { InteractionHandler } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';
import { ids } from '../shared/ids';
import { ButtonHandler } from '../core/button.handler';

export function runTicketClose(
  deps: Pick<Services, 'tickets'>,
  interaction: ButtonInteraction,
): Promise<void> {
  return deps.tickets.askClose(interaction);
}

export class TicketCloseHandler extends ButtonHandler {
  public constructor(
    context: InteractionHandler.LoaderContext,
    _options: InteractionHandler.Options,
  ) {
    super(context, ids.ticketClose);
  }

  public override run(interaction: ButtonInteraction): Promise<void> {
    return runTicketClose(currentClient().services, interaction);
  }
}
