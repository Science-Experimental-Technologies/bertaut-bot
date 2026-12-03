import { Listener } from '@sapphire/framework';
import { Events, type GuildMember } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';

export interface GuildMemberAddDeps {
  invites: Pick<Services['invites'], 'resolve'>;
  welcome: Pick<Services['welcome'], 'handle'>;
  memberCount: Pick<Services['memberCount'], 'requestSync'>;
}

export async function runGuildMemberAdd(
  deps: GuildMemberAddDeps,
  member: GuildMember,
): Promise<void> {
  deps.memberCount.requestSync(member.guild);

  if (member.user.bot) {
    return;
  }

  const invite = await deps.invites.resolve(member.guild).catch(() => null);
  await deps.welcome.handle(member, invite);
}

export class GuildMemberAddListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.GuildMemberAdd });
  }

  async run(member: GuildMember): Promise<void> {
    await runGuildMemberAdd(currentClient().services, member);
  }
}
