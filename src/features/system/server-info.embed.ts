import type { EmbedBuilder } from 'discord.js';
import { fieldsEmbed } from '../../shared/embed.kit';

export interface GuildInfo {
  name: string;
  ownerId: string;
  memberCount: number;
  roleCount: number;
  channelCount: number;
  createdAt: Date;
  iconUrl: string | null;
}

export function buildServerInfoEmbed(info: GuildInfo): EmbedBuilder {
  const embed = fieldsEmbed('primary', `📊 ${info.name}`, [
    { name: 'Owner', value: `<@${info.ownerId}>`, inline: true },
    { name: 'Members', value: `${info.memberCount}`, inline: true },
    { name: 'Roles', value: `${info.roleCount}`, inline: true },
    { name: 'Channels', value: `${info.channelCount}`, inline: true },
    { name: 'Created', value: info.createdAt.toISOString().slice(0, 10) },
  ]);

  if (info.iconUrl) {
    embed.setThumbnail(info.iconUrl);
  }

  return embed;
}
