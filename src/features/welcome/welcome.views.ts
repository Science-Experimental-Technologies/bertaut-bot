import { EmbedBuilder, type GuildMember } from 'discord.js';
import { colors } from '../../shared/theme';

export interface WelcomeViewChannels {
  verifyChannelId: string;
}

function verifyLine(channelId: string): string {
  return channelId.length > 0
    ? `Read the server rules, then verify your membership in <#${channelId}> to access the community.`
    : 'Read the server rules, then verify your membership to access the community.';
}

export class WelcomeViews {
  constructor(private readonly channels: WelcomeViewChannels) {}

  welcome(member: GuildMember): EmbedBuilder {
    const description = [
      `Welcome <@${member.id}>! You are member **#${member.guild.memberCount}**.`,
      '',
      verifyLine(this.channels.verifyChannelId),
    ].join('\n');

    return this.withIcon(
      new EmbedBuilder()
        .setColor(colors.brand)
        .setTitle('Welcome to BERTAUT')
        .setDescription(description),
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
