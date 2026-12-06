import { Command } from '@sapphire/framework';
import {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { currentClient } from '../client';
import { colors } from '../shared/theme';
import { parseVoiceChannelId } from '../features/voice/stay-vc.command';

export class StayVc extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'stay-vc', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('stay-vc')
        .setDescription('Buat bot menetap di voice channel')
        .addStringOption((option) =>
          option.setName('vc').setDescription('ID atau mention voice channel').setRequired(true),
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const channelId = parseVoiceChannelId(interaction.options.getString('vc', true));

    if (!channelId) {
      await interaction.reply({
        content:
          'ID VC tidak valid. Contoh: `/stay-vc vc:1520347100196507658` atau mention channel.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const guild = interaction.guild;

    if (!guild) {
      await interaction.reply({
        content: 'Command ini hanya bisa dipakai di server.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const channel = await guild.channels.fetch(channelId).catch(() => null);

    if (!channel?.isVoiceBased()) {
      await interaction.reply({
        content: 'Channel itu bukan voice channel di server ini.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const me = guild.members.me ?? (await guild.members.fetchMe());
    const permissions = channel.permissionsFor(me);

    if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect])) {
      await interaction.reply({
        content: `Bot tidak punya izin View Channel + Connect di ${channel}.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    try {
      const snapshot = await currentClient().services.stayVc.join(channelId);
      const embed = new EmbedBuilder()
        .setColor(colors.success)
        .setTitle('🔊 Stay VC aktif')
        .setDescription(`Bot menetap di ${channel} supaya durasi ruang tidak reset.`)
        .addFields(
          { name: 'Channel', value: `${channel}`, inline: true },
          { name: 'Status', value: snapshot.phase, inline: true },
          { name: 'Target', value: '24/7', inline: true },
        );

      await interaction.reply({ embeds: [embed] });
    } catch (error) {
      await interaction.reply({
        content: `Gagal join VC: ${error instanceof Error ? error.message : String(error)}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }
}
