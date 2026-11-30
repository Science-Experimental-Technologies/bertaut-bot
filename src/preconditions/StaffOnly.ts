import { AllFlowsPrecondition, type Command, type Precondition } from '@sapphire/framework';
import type { ChatInputCommandInteraction } from 'discord.js';
import { currentClient } from '../client';
import { hasStaffRole, STAFF_DENIED_MESSAGE } from '../shared/access';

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
    const roleIds = memberRoleIds(interaction);

    if (!hasStaffRole(roleIds, currentClient().config.commandRoleId)) {
      return this.error({ message: STAFF_DENIED_MESSAGE });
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

function memberRoleIds(interaction: ChatInputCommandInteraction): string[] {
  const member = interaction.member;

  if (!member) {
    return [];
  }

  const roles = (member as { roles?: unknown }).roles;

  if (roles && typeof roles === 'object' && 'cache' in roles) {
    return [...(roles as { cache: Map<string, unknown> }).cache.keys()];
  }

  if (Array.isArray(roles)) {
    return roles as string[];
  }

  return [];
}
