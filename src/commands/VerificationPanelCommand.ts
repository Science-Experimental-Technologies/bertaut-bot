import {
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { BotCommand } from './BotCommand';
import { VerificationPanelManager } from '../panels/VerificationPanelManager';
import { staffOnly } from './CommandAccess';

export class VerificationPanelCommand implements BotCommand {
  readonly data = staffOnly(
    new SlashCommandBuilder()
      .setName('verification-panel')
      .setDescription('Refresh the verification panel'),
  );

  constructor(private readonly panel: VerificationPanelManager) {}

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
      await interaction.editReply({ content: `✅ Verification panel diperbarui: ${message.url}` });
    } catch (error) {
      console.error('Failed to refresh verification panel:', error);
      await interaction.editReply({ content: '❌ Gagal memperbarui verification panel.' });
    }
  }
}
