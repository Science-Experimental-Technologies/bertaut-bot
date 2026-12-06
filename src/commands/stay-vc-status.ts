import { Command } from '@sapphire/framework';
import {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { currentClient } from '../client';
import { colors } from '../shared/theme';
import { formatElapsed } from '../features/voice/stay-vc.command';

const phaseLabel: Record<string, string> = {
  idle: 'idle',
  connecting: 'menyambung',
  connected: 'connected',
  reconnecting: 'reconnecting',
};

export class StayVcStatus extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'stay-vc-status', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('stay-vc-status')
        .setDescription('Lihat status stay-vc')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const service = currentClient().services.stayVc;
    const snapshot = service.snapshot();
    const channel = snapshot.channelId ? `<#${snapshot.channelId}>` : '—';
    const retry = snapshot.retryDelayMs ? `${Math.round(snapshot.retryDelayMs / 1000)} detik` : '—';
    const embed = new EmbedBuilder()
      .setColor(snapshot.phase === 'connected' ? colors.success : colors.warning)
      .setTitle('📡 Status Stay VC')
      .addFields(
        { name: 'Channel', value: channel, inline: true },
        { name: 'Fase', value: phaseLabel[snapshot.phase] ?? snapshot.phase, inline: true },
        { name: 'Durasi sesi', value: formatElapsed(service.elapsedMs()), inline: true },
        { name: 'Percobaan', value: String(snapshot.attempts), inline: true },
        { name: 'Retry berikutnya', value: retry, inline: true },
        { name: 'Error terakhir', value: snapshot.lastError ?? '—' },
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }
}
