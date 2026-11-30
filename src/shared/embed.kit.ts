import { EmbedBuilder, type APIEmbedField } from 'discord.js';
import { FOOTER, colors, type Tone } from './theme';

export function embed(tone: Tone, title: string, description?: string): EmbedBuilder {
  const builder = new EmbedBuilder()
    .setColor(colors[tone])
    .setTitle(title)
    .setFooter({ text: FOOTER })
    .setTimestamp();

  if (description) {
    builder.setDescription(description);
  }

  return builder;
}

export function fieldsEmbed(
  tone: Tone,
  title: string,
  fields: APIEmbedField[],
  description?: string,
): EmbedBuilder {
  return embed(tone, title, description).addFields(fields);
}
