import { EmbedBuilder, type GuildMember } from 'discord.js';
import { colors } from '../../shared/theme';
import type { InviteState } from './invite.tracker';

export interface WelcomeViewChannels {
  verifyChannelId: string;
}

function verifyLine(channelId: string): string {
  return channelId.length > 0
    ? `Read the server rules, then verify your membership in <#${channelId}> to access the community.`
    : 'Read the server rules, then verify your membership to access the community.';
}

function inviteLine(invite: InviteState | null | undefined): string | null {
  if (!invite) {
    return null;
  }

  const inviter = invite.inviterId ? `<@${invite.inviterId}>` : 'unknown';
  return `Invited by ${inviter} · \`${invite.code}\``;
}

export class WelcomeViews {
  constructor(private readonly channels: WelcomeViewChannels) {}

  welcome(member: GuildMember, invite?: InviteState | null): EmbedBuilder {
    const lines = [`Welcome <@${member.id}>! You are member **#${member.guild.memberCount}**.`];
    const invited = inviteLine(invite);

    if (invited) {
      lines.push(invited);
    }

    lines.push('', verifyLine(this.channels.verifyChannelId));

    return this.withIcon(
      new EmbedBuilder()
        .setColor(colors.brand)
        .setTitle('Welcome to BERTAUT')
        .setDescription(lines.join('\n')),
      member,
    );
  }

  goodbye(member: GuildMember): EmbedBuilder {
    const description = [
      `Goodbye <@${member.id}>! Thanks for being part of **BERTAUT**.`,
      '',
      `We are now **#${member.guild.memberCount}** members.`,
    ].join('\n');

    return this.withIcon(
      new EmbedBuilder()
        .setColor(colors.muted)
        .setTitle('Goodbye from BERTAUT')
        .setDescription(description),
      member,
    );
  }

  private withIcon(embed_: EmbedBuilder, member: GuildMember): EmbedBuilder {
    const icon = member.guild.iconURL({ size: 256 });

    if (icon) {
      embed_.setThumbnail(icon);
    }

    return embed_;
  }
}
