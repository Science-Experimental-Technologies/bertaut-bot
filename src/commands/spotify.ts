import { Command } from '@sapphire/framework';
import {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { currentClient } from '../client';
import { describeSpotifyError } from '../features/spotify/spotify.api';
import { formatDuration, type SpotifyStatus } from '../features/spotify/spotify.types';
import { colors, FOOTER } from '../shared/theme';

const BAR_WIDTH = 12;

function progressBar(position: number, duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) {
    return '';
  }

  const ratio = Math.min(1, Math.max(0, position / duration));
  const filled = Math.round(ratio * BAR_WIDTH);

  return `${'▬'.repeat(filled)}🔘${'▬'.repeat(Math.max(0, BAR_WIDTH - filled - 1))}`;
}

export class SpotifyCommand extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'spotify', preconditions: ['StaffRoleOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('spotify')
        .setDescription('Putar Spotify di voice channel Riski')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand((sub) =>
          sub
            .setName('play')
            .setDescription('Putar lagu, playlist, atau link Spotify')
            .addStringOption((option) =>
              option
                .setName('query')
                .setDescription('Judul lagu, link open.spotify.com, atau URI spotify:')
                .setRequired(true)
                .setMaxLength(200),
            ),
        )
        .addSubcommand((sub) =>
          sub.setName('status').setDescription('Lihat lagu yang sedang diputar'),
        )
        .addSubcommand((sub) => sub.setName('pause').setDescription('Pause playback'))
        .addSubcommand((sub) => sub.setName('resume').setDescription('Lanjutkan playback'))
        .addSubcommand((sub) => sub.setName('skip').setDescription('Lagu berikutnya'))
        .addSubcommand((sub) => sub.setName('previous').setDescription('Lagu sebelumnya'))
        .addSubcommand((sub) => sub.setName('stop').setDescription('Stop playback'))
        .addSubcommand((sub) =>
          sub.setName('pair').setDescription('Ambil kode pairing Spotify device auth'),
        ),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const service = currentClient().services.spotify;

    if (!service.enabled) {
      await interaction.reply({
        content: 'Spotify bridge mati. Set `SPOTIFY_ENABLED=true` di `.env` lalu restart bot.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      switch (interaction.options.getSubcommand(true)) {
        case 'play': {
          const query = interaction.options.getString('query', true);
          const result = await service.play(query);
          const embed = new EmbedBuilder()
            .setColor(colors.success)
            .setTitle('▶️ Diputar')
            .setDescription(result.label)
            .setFooter({ text: FOOTER });

          await interaction.editReply({ embeds: [embed] });
          return;
        }
        case 'status': {
          await interaction.editReply({ embeds: [this.renderStatus(await service.status())] });
          return;
        }
        case 'pause': {
          await service.pause();
          await interaction.editReply({ content: '⏸️ Paused.' });
          return;
        }
        case 'resume': {
          await service.resume();
          await interaction.editReply({ content: '▶️ Lanjut.' });
          return;
        }
        case 'skip': {
          await service.skip();
          await interaction.editReply({ content: '⏭️ Skip.' });
          return;
        }
        case 'previous': {
          await service.previous();
          await interaction.editReply({ content: '⏮️ Balik ke lagu sebelumnya.' });
          return;
        }
        case 'stop': {
          await service.stopPlayback();
          await interaction.editReply({ content: '⏹️ Stop.' });
          return;
        }
        case 'pair': {
          const auth = await service.deviceAuth();
          await interaction.editReply({
            content: auth
              ? `Buka ${auth.url} lalu masukkan kode \`${auth.code}\`.`
              : 'Device auth nggak butuh pairing (sudah login atau credentials-nya bukan device_auth).',
          });
          return;
        }
        default: {
          await interaction.editReply({ content: 'Subcommand tidak dikenal.' });
        }
      }
    } catch (error) {
      const embed = new EmbedBuilder()
        .setColor(colors.danger)
        .setTitle('Spotify gagal')
        .setDescription(describeSpotifyError(error))
        .setFooter({ text: FOOTER });

      await interaction.editReply({ embeds: [embed] });
    }
  }

  private renderStatus(status: SpotifyStatus | null): EmbedBuilder {
    if (!status) {
      return new EmbedBuilder()
        .setColor(colors.muted)
        .setTitle('Spotify idle')
        .setDescription('Belum ada sesi Spotify aktif. Pakai `/spotify play` dulu.')
        .setFooter({ text: FOOTER });
    }

    const track = status.track;
    const embed = new EmbedBuilder()
      .setColor(status.paused ? colors.warning : colors.primary)
      .setFooter({ text: FOOTER });

    if (!track) {
      return embed
        .setTitle('Spotify standby')
        .setDescription('Device siap, belum ada lagu yang jalan.');
    }

    const bar = progressBar(track.position, track.duration);

    embed
      .setTitle(status.paused ? '⏸️ Paused' : '🎵 Now playing')
      .setDescription(`**${track.name}**\n${track.artist_names.join(', ')}`)
      .addFields(
        { name: 'Waktu', value: `${formatDuration(track.position)} ${bar} ${formatDuration(track.duration)}` },
        { name: 'Album', value: track.album_name || '-', inline: true },
        { name: 'Device', value: status.device_name, inline: true },
        { name: 'Volume', value: `${status.volume}%`, inline: true },
      );

    if (track.album_cover_url) {
      embed.setThumbnail(track.album_cover_url);
    }

    return embed;
  }
}
