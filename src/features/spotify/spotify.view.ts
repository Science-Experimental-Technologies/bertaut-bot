import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import type { PlaybackView } from './spotify.service';
import { formatDuration } from './spotify.types';
import { FOOTER } from '../../shared/theme';

const SPOTIFY_GREEN = 0x1db954;

export const CONTROL_PREFIX = 'playsong';

export function progressBar(position: number, duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) {
    return '';
  }

  const width = 12;
  const ratio = Math.min(1, Math.max(0, position / duration));
  const filled = Math.round(ratio * width);

  return `${'▬'.repeat(filled)}🔘${'▬'.repeat(Math.max(0, width - filled - 1))}`;
}

export function sourceLabel(mode: PlaybackView['mode']): string {
  return mode === 'librespot' ? 'Spotify Premium' : 'YouTube (tanpa akun)';
}

function headline(view: PlaybackView): string {
  if (!view.label) {
    return 'Belum ada lagu';
  }

  return view.paused ? 'Paused' : 'Now Playing';
}

export function buildPlaybackEmbed(view: PlaybackView): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(SPOTIFY_GREEN)
    .setAuthor({
      name: headline(view),
      iconURL: view.cover ?? undefined,
    })
    .setFooter({ text: `${FOOTER} • ${sourceLabel(view.mode)}` });

  if (!view.label) {
    return embed.setDescription('Belum ada lagu yang diputar.\nTag `/play-song play` buat mulai.');
  }

  const lines = [`• [${view.label}](${view.url ?? 'https://open.spotify.com'})`];

  if (view.requester) {
    lines.push(`• <@${view.requester}>`);
  }

  if (view.artist) {
    lines.push(`• ${view.artist}`);
  }

  const total = view.durationMs > 0 ? view.durationMs : view.positionMs;
  lines.push(`• Duration: ${formatDuration(total)}`);

  embed.setDescription(lines.join('\n'));

  if (view.cover) {
    embed.setThumbnail(view.cover);
  }

  if (view.durationMs > 0) {
    embed.addFields({
      name: 'Progress',
      value: `${progressBar(view.positionMs, view.durationMs)} ${formatDuration(view.positionMs)} / ${formatDuration(view.durationMs)}`,
    });
  }

  return embed;
}

export function buildPlaybackControls(view: PlaybackView): ActionRowBuilder<ButtonBuilder>[] {
  const idle = !view.label;

  const button = (id: string, emoji: string, style: ButtonStyle, disabled = false) =>
    new ButtonBuilder()
      .setCustomId(`${CONTROL_PREFIX}:${id}`)
      .setEmoji(emoji)
      .setStyle(style)
      .setDisabled(disabled);

  const first = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button('prev', '⏮️', ButtonStyle.Secondary, !view.canPrevious || idle),
    button(
      'toggle',
      view.playing ? '⏸️' : '▶️',
      ButtonStyle.Primary,
      idle,
    ),
    button('next', '⏭️', ButtonStyle.Secondary, !view.canNext || idle),
    button('stop', '⏹️', ButtonStyle.Danger, idle),
  );

  const second = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button('loop', '🔁', view.repeat ? ButtonStyle.Success : ButtonStyle.Secondary),
    button('replay', '🔄', ButtonStyle.Secondary, idle),
    button('shuffle', '🔀', view.shuffle ? ButtonStyle.Success : ButtonStyle.Secondary),
    button('like', '❤️', view.liked ? ButtonStyle.Success : ButtonStyle.Secondary, idle),
  );

  return [first, second];
}
