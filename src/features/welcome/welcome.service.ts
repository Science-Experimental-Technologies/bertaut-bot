import type { GuildMember } from 'discord.js';
import type { InviteState } from './invite.tracker';
import type { WelcomeViews } from './welcome.views';

export interface WelcomeServiceConfig {
  welcomeChannelId: string;
  tamuRoleId: string;
}

export interface WelcomeServiceDeps {
  config: WelcomeServiceConfig;
  views: WelcomeViews;
}

export interface WelcomeResult {
  roleGranted: boolean;
  welcomed: boolean;
}

export interface GoodbyeResult {
  goodbye: boolean;
}

export class WelcomeService {
  constructor(private readonly deps: WelcomeServiceDeps) {}

  async handle(member: GuildMember, invite: InviteState | null): Promise<WelcomeResult> {
    if (member.user.bot) {
      return { roleGranted: false, welcomed: false };
    }

    const { config, views } = this.deps;
    let roleGranted = false;

    if (config.tamuRoleId && !member.roles.cache.has(config.tamuRoleId)) {
      try {
        await member.roles.add(config.tamuRoleId, 'Auto Guest on join');
        roleGranted = true;
      } catch {
        roleGranted = false;
      }
    }

    let welcomed = false;

    if (config.welcomeChannelId) {
      const channel = await member.guild.channels.fetch(config.welcomeChannelId).catch(() => null);

      if (channel?.isTextBased() && channel.isSendable()) {
        try {
          await channel.send({ embeds: [views.welcome(member, invite)] });
          welcomed = true;
        } catch {
          welcomed = false;
        }
      }
    }

    return { roleGranted, welcomed };
  }

  async handleLeave(member: GuildMember): Promise<GoodbyeResult> {
    if (member.user.bot) {
      return { goodbye: false };
    }

    const { config, views } = this.deps;
    let goodbye = false;

    if (config.welcomeChannelId) {
      const channel = await member.guild.channels.fetch(config.welcomeChannelId).catch(() => null);

      if (channel?.isTextBased() && channel.isSendable()) {
        try {
          await channel.send({ embeds: [views.goodbye(member)] });
          goodbye = true;
        } catch {
          goodbye = false;
        }
      }
    }

    return { goodbye };
  }
}
