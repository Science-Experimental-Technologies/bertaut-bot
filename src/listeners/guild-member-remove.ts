import { Listener } from '@sapphire/framework';
import { Events, type GuildMember } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';

export interface GuildMemberRemoveDeps {
  welcome: Pick<Services['welcome'], 'handleLeave'>;
}

export function runGuildMemberRemove(
  deps: GuildMemberRemoveDeps,
  member: GuildMember,
): Promise<void> {
  return deps.welcome.handleLeave(member).then(() => undefined);
}

export class GuildMemberRemoveListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.GuildMemberRemove });
  }

  async run(member: GuildMember): Promise<void> {
    await runGuildMemberRemove(currentClient().services, member);
  }
}
