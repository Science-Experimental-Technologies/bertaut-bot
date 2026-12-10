import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import type { PlaybackView } from './spotify.service';
import { formatDuration } from './spotify.types';
import { colors, FOOTER } from '../../shared/theme';

const BAR_WIDTH = 12;

export const CONTROL_PREFIX = 'playsong';

export function progressBar(position: number, duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) {
    return '';
  }

  const ratio = Math.min(1, Math.max(0, position / duration));
  const filled = Math.round(ratio * BAR_WIDTH);

  return `${'▬'.repeat(filled)}🔘${'▬'.repeat(Math.max(0, BAR_WIDTH - filled - 1))}`;
}

export function sourceLabel(mode: PlaybackView['mode']): string {
  return mode === 'librespot' ? 'Spotify Premium' : 'YouTube (tanpa akun)';
}

export function buildPlaybackEmbed(view: PlaybackView): EmbedBuilder {
  const source = sourceLabel(view.mode);

  if (!view.label) {
    return new EmbedBuilder()
      .setColor(colors.muted)
      .setTitle('💤 Belum ada lagu')
      .setDescription(`Sumber: **${source}**. Tag \`/play-song play\` buat mulai.`)
      .setFooter({ text: FOOTER });
  }

  const embed = new EmbedBuilder()
    .setColor(view.paused ? colors.warning : colors.primary)
    .setTitle(view.paused ? '⏸️ Pause' : '🎵 Now playing')
    .setDescription(`**${view.label}**`)
    .setFooter({ text: `${FOOTER} • ${source}` });

  if (view.durationMs > 0) {
    embed.addFields({
      name: 'Waktu',
      value: `${formatDuration(view.positionMs)} ${progressBar(view.positionMs, view.durationMs)} ${formatDuration(view.durationMs)}`,
    });
  } else if (view.positionMs > 0) {
    embed.addFields({ name: 'Durasi', value: formatDuration(view.positionMs) });
  }

  return embed;
}

export function buildPlaybackControls(view: PlaybackView): ActionRowBuilder<ButtonBuilder> {
  const idle = !view.label;
  const canSkip = view.mode === 'librespot' && !idle;

  const toggle = new ButtonBuilder()
    .setCustomId(`${CONTROL_PREFIX}:toggle`)
    .setLabel(view.paused ? 'Resume' : 'Pause')
    .setEmoji(view.paused ? '▶️' : '⏸️')
    .setStyle(ButtonStyle.Primary)
    .setDisabled(idle);

  const skip = new ButtonBuilder()
    .setCustomId(`${CONTROL_PREFIX}:skip`)
    .setLabel('Skip')
    .setEmoji('⏭️')
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(!canSkip);

  const stop = new ButtonBuilder()
    .setCustomId(`${CONTROL_PREFIX}:stop`)
    .setLabel('Stop')
    .setEmoji('⏹️')
    .setStyle(ButtonStyle.Danger)
    .setDisabled(idle);

  return new ActionRowBuilder<ButtonBuilder>().addComponents(toggle, skip, stop);
}
