import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';

export interface BotCommand {
  readonly data: SlashCommandBuilder;
  execute(interaction: ChatInputCommandInteraction): Promise<void>;
}
