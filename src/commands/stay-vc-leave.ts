import { Command } from '@sapphire/framework';
import {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { currentClient } from '../client';
import { colors } from '../shared/theme';

export class StayVcLeave extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'stay-vc-leave', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('stay-vc-leave')
        .setDescription('Hentikan bot menetap di voice channel')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const before = currentClient().services.stayVc.snapshot();
    currentClient().services.stayVc.leave();
    const channel = before.channelId ? `<#${before.channelId}>` : 'voice channel';
    const embed = new EmbedBuilder()
      .setColor(colors.warning)
      .setTitle('🔇 Stay VC dihentikan')
      .setDescription(`Bot keluar dari ${channel} dan state tersimpan sudah dihapus.`);

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }
}
