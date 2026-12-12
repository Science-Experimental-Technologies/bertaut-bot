import { Command } from '@sapphire/framework';
import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { currentClient } from '../client';
import { describeSpotifyError } from '../features/spotify/spotify.api';
import {
  buildNoticeContainer,
  buildPlaybackContainer,
  describeComponentFailure,
} from '../features/spotify/spotify.view';
import { colors } from '../shared/theme';

export class PlaySongCommand extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'play-song' });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('play-song')
        .setDescription('Putar lagu di voice channel Riski — bebas buat semua member')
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
      });
      return;
    }

    await interaction.reply({
      components: [buildNoticeContainer('### Nyari lagu…')],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });

    try {
      switch (interaction.options.getSubcommand(true)) {
        case 'play': {
          const query = interaction.options.getString('query', true);
          await service.play(query, interaction.user.id);
          await this.showPlayback(interaction);
          return;
        }
        case 'status': {
          await this.showPlayback(interaction);
          return;
        }
        case 'pause': {
          await service.pause();
          await this.showPlayback(interaction);
          return;
        }
        case 'resume': {
          await service.resume();
          await this.showPlayback(interaction);
          return;
        }
        case 'skip': {
          await service.skip();
          await this.showPlayback(interaction);
          return;
        }
        case 'previous': {
          await service.previous();
          await this.showPlayback(interaction);
          return;
        }
        case 'stop': {
          await service.stopPlayback();
          await this.showPlayback(interaction);
          return;
        }
        case 'pair': {
          const auth = await service.deviceAuth();
          await interaction.editReply({
            components: [
              buildNoticeContainer(
                auth
                  ? `Buka ${auth.url} lalu masukkan kode \`${auth.code}\`.`
                  : 'Device auth nggak butuh pairing (sudah login atau credentials-nya bukan device_auth).',
              ),
            ],
            allowedMentions: { parse: [] },
          });
          return;
        }
        default: {
          await interaction.editReply({
            components: [buildNoticeContainer('Subcommand tidak dikenal.')],
            allowedMentions: { parse: [] },
          });
        }
      }
    } catch (error) {
      this.container.logger.warn(`play-song gagal: ${describeComponentFailure(error)}`);
      await interaction.editReply({
        components: [
          buildNoticeContainer(`### Playback gagal\n${describeSpotifyError(error)}`, colors.danger),
        ],
        allowedMentions: { parse: [] },
      });
    }
  }

  private async showPlayback(interaction: ChatInputCommandInteraction): Promise<void> {
    const client = currentClient();
    const view = await client.services.spotify.view();

    try {
      const message = await interaction.editReply({
        components: [buildPlaybackContainer(view)],
        allowedMentions: { parse: [] },
      });
      client.services.spotifyPanel.attach(message);
    } catch (error) {
      this.container.logger.warn(`play-song panel gagal: ${describeComponentFailure(error)}`);
      const message = await interaction.editReply({
        components: [buildPlaybackContainer(view, { controls: false })],
        allowedMentions: { parse: [] },
      });
      client.services.spotifyPanel.attach(message);
    }
  }
}
