import type { APIEmbedField, GuildMember } from 'discord.js';
import type { InviteState } from './invite.tracker';
import type { WelcomeViews } from './welcome.views';

export interface WelcomeServiceConfig {
  welcomeChannelId: string;
  tamuRoleId: string;
}

export interface WelcomeLogger {
  log(title: string, description: string, fields?: APIEmbedField[]): Promise<void>;
}

export interface WelcomeServiceDeps {
  config: WelcomeServiceConfig;
  logger: WelcomeLogger;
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

    const { config, logger, views } = this.deps;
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
          await channel.send({ embeds: [views.welcome(member)] });
          welcomed = true;
        } catch {
          welcomed = false;
        }
      }
    }

    const guestStatus = roleGranted
      ? 'diberikan'
      : config.tamuRoleId && member.roles.cache.has(config.tamuRoleId)
        ? 'sudah ada'
        : 'tidak diberikan';

    const fields: APIEmbedField[] = [
      { name: 'Member', value: member.user.tag, inline: true },
      {
        name: 'Invite',
        value: invite
          ? `\`${invite.code}\` oleh ${invite.inviterId ? `<@${invite.inviterId}>` : 'tidak diketahui'}`
          : 'Tidak diketahui',
        inline: true,
      },
      { name: 'Guest', value: guestStatus, inline: true },
    ];

    await logger
      .log('👋 Member baru', `<@${member.id}> bergabung ke server.`, fields)
      .catch(() => {});

    return { roleGranted, welcomed };
  }

  async handleLeave(member: GuildMember): Promise<GoodbyeResult> {
    if (member.user.bot) {
      return { goodbye: false };
    }

    const { config, logger, views } = this.deps;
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

    await logger
      .log('👋 Member keluar', `<@${member.id}> keluar dari server.`, [
        { name: 'Member', value: member.user.tag, inline: true },
        { name: 'Sisa member', value: String(member.guild.memberCount), inline: true },
      ])
      .catch(() => {});

    return { goodbye };
  }
}
