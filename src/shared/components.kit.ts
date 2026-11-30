import { ActionRowBuilder, ButtonBuilder, type ButtonStyle } from 'discord.js';

export interface ButtonSpec {
  id: string;
  label: string;
  style: ButtonStyle;
  emoji?: string;
  disabled?: boolean;
}

export function button(spec: ButtonSpec): ButtonBuilder {
  const builder = new ButtonBuilder()
    .setCustomId(spec.id)
    .setLabel(spec.label)
    .setStyle(spec.style);

  if (spec.emoji) {
    builder.setEmoji(spec.emoji);
  }

  if (spec.disabled !== undefined) {
    builder.setDisabled(spec.disabled);
  }

  return builder;
}

export function row(...items: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(...items);
}
