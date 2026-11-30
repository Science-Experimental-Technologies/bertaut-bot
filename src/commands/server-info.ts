import { Command } from '@sapphire/framework';
import { PermissionFlagsBits, type ChatInputCommandInteraction } from 'discord.js';
import { buildServerInfoEmbed } from '../features/system/server-info.embed';
import { replyEphemeral } from '../shared/reply';

export class ServerInfo extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'server-info', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('server-info')
        .setDescription('Info server ini')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const guild = interaction.guild;

    if (!guild) {
      await replyEphemeral(interaction, '❌ Command ini hanya bisa dipakai di server.');
      return;
    }

    await interaction.reply({
      embeds: [
        buildServerInfoEmbed({
          name: guild.name,
          ownerId: guild.ownerId,
          memberCount: guild.memberCount,
          roleCount: guild.roles.cache.size,
          channelCount: guild.channels.cache.size,
          createdAt: guild.createdAt,
          iconUrl: guild.iconURL({ size: 256 }),
        }),
      ],
    });
  }
}
