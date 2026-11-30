import { InteractionHandler } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';
import { ids } from '../shared/ids';
import { ButtonHandler } from '../core/button.handler';

export function runTicketCloseConfirm(
  deps: Pick<Services, 'tickets'>,
  interaction: ButtonInteraction,
): Promise<void> {
  return deps.tickets.confirmClose(interaction);
}

export class TicketCloseConfirmHandler extends ButtonHandler {
  public constructor(
    context: InteractionHandler.LoaderContext,
    _options: InteractionHandler.Options,
  ) {
    super(context, ids.ticketCloseConfirm);
  }

  public override run(interaction: ButtonInteraction): Promise<void> {
    return runTicketCloseConfirm(currentClient().services, interaction);
  }
}
