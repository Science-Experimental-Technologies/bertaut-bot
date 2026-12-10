import { AllFlowsPrecondition, type Command, type Precondition } from '@sapphire/framework';
import type { ChatInputCommandInteraction } from 'discord.js';
import { currentClient } from '../client';
import { staffCommandDenial } from '../shared/access';
import { memberRoleIds } from '../shared/member-roles';

declare module '@sapphire/framework' {
  interface Preconditions {
    StaffOnly: never;
  }
}

export class StaffOnly extends AllFlowsPrecondition {
  public override chatInputRun(
    interaction: ChatInputCommandInteraction,
    _command: Command,
    _context: Precondition.Context,
  ): Precondition.Result {
    const config = currentClient().config;
    const denial = staffCommandDenial(
      memberRoleIds(interaction.member),
      interaction.channel,
      config.commandRoleId,
      config.commandCategoryId,
    );

    if (denial) {
      return this.error({ message: denial });
    }

    return this.ok();
  }

  public override messageRun(): Precondition.Result {
    return this.ok();
  }

  public override contextMenuRun(): Precondition.Result {
    return this.ok();
  }
}
