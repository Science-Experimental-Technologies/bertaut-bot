import { AllFlowsPrecondition, type Command, type Precondition } from '@sapphire/framework';
import type { ChatInputCommandInteraction } from 'discord.js';
import { currentClient } from '../client';
import { staffRoleDenial } from '../shared/access';
import { memberRoleIds } from '../shared/member-roles';

declare module '@sapphire/framework' {
  interface Preconditions {
    StaffRoleOnly: never;
  }
}

/**
 * Sama seperti StaffOnly, tapi tanpa batas kategori channel.
 * Dipakai command yang tetap staff-only namun harus bisa jalan di luar kategori Staff.
 */
export class StaffRoleOnly extends AllFlowsPrecondition {
  public override chatInputRun(
    interaction: ChatInputCommandInteraction,
    _command: Command,
    _context: Precondition.Context,
  ): Precondition.Result {
    const denial = staffRoleDenial(
      memberRoleIds(interaction.member),
      currentClient().config.commandRoleId,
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
