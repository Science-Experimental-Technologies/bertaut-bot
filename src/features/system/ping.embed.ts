import type { EmbedBuilder } from 'discord.js';
import { fieldsEmbed } from '../../shared/embed.kit';

export function buildPingEmbed(roundTripMs: number, wsPingMs: number): EmbedBuilder {
  return fieldsEmbed('success', '🏓 Pong!', [
    { name: 'Round-trip', value: `${roundTripMs} ms`, inline: true },
    { name: 'WebSocket', value: `${wsPingMs} ms`, inline: true },
  ]);
}
