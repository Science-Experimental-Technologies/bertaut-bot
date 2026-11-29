import {
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { BotCommand } from './BotCommand';
import { TicketPanelManager } from '../panels/TicketPanelManager';
import { staffOnly } from './CommandAccess';

export class TicketPanelCommand implements BotCommand {
  readonly data = staffOnly(
    new SlashCommandBuilder()
      .setName('ticket-panel')
      .setDescription('Refresh the support ticket panel'),
  );

  constructor(private readonly panel: TicketPanelManager) {}

  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply({
        content: '❌ Butuh permission **Manage Server**.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const message = await this.panel.ensure(true);
      await interaction.editReply({ content: `✅ Ticket panel diperbarui: ${message.url}` });
    } catch (error) {
      console.error('Failed to refresh ticket panel:', error);
      await interaction.editReply({ content: '❌ Gagal memperbarui ticket panel.' });
    }
  }
}
