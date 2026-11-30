import { Command } from '@sapphire/framework';
import { PermissionFlagsBits, type ChatInputCommandInteraction } from 'discord.js';
import { buildPingEmbed } from '../features/system/ping.embed';

export class Ping extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'ping', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('ping')
        .setDescription('Cek latency bot')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const started = Date.now();
    await interaction.reply('🏓 Pinging...');
    const roundTrip = Date.now() - started;

    await interaction.editReply({
      content: '',
      embeds: [buildPingEmbed(roundTrip, interaction.client.ws.ping)],
    });
  }
}
