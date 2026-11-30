import { InteractionHandler } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';
import { ids } from '../shared/ids';
import { ButtonHandler } from '../core/button.handler';

export function runVerifyStart(
  deps: Pick<Services, 'verification'>,
  interaction: ButtonInteraction,
): Promise<void> {
  return deps.verification.handle(interaction);
}

export class VerifyStartHandler extends ButtonHandler {
  public constructor(
    context: InteractionHandler.LoaderContext,
    _options: InteractionHandler.Options,
  ) {
    super(context, ids.verifyStart);
  }

  public override run(interaction: ButtonInteraction): Promise<void> {
    return runVerifyStart(currentClient().services, interaction);
  }
}
