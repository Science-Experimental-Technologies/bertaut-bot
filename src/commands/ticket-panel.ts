import { Command } from '@sapphire/framework';
import { MessageFlags, PermissionFlagsBits, type ChatInputCommandInteraction } from 'discord.js';
import { currentClient } from '../client';
import { replyEphemeral } from '../shared/reply';

export class TicketPanelCommand extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'ticket-panel', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('ticket-panel')
        .setDescription('Kirim ulang panel ticket')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const permissions = interaction.memberPermissions;

    if (!permissions?.has(PermissionFlagsBits.ManageGuild)) {
      await replyEphemeral(interaction, '❌ Butuh permission **Manage Server**.');
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const message = await currentClient().services.panels.ticket.ensure(true);
      await interaction.editReply(`✅ Ticket panel diperbarui: ${message.url}`);
    } catch (error) {
      this.container.logger.error(error);
      await interaction.editReply('❌ Gagal memperbarui ticket panel.');
    }
  }
}
