import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SectionBuilder,
} from 'discord.js';
import type { PlaybackView } from './spotify.service';
import { formatDuration } from './spotify.types';

const SPOTIFY_GREEN = 0x1db954;

export const CONTROL_PREFIX = 'playsong';

/**
 * Glyph teks murni (bukan emoji berwarna) supaya panel tampil monokrom dan rapi.
 */
const ICON = {
  previous: '\u25C0\u25C0',
  pause: '\u275A\u275A',
  play: '\u25B6',
  next: '\u25B6\u25B6',
  stop: '\u25A0',
  loop: '\u27F3',
  replay: '\u21BA',
  shuffle: '\u21C4',
  like: '\u2665',
  unlike: '\u2661',
} as const;

export function progressBar(position: number, duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) {
    return '';
  }

  const width = 12;
  const ratio = Math.min(1, Math.max(0, position / duration));
  const filled = Math.round(ratio * width);

  return `${'▬'.repeat(filled)}●${'▬'.repeat(Math.max(0, width - filled - 1))}`;
}

function headline(view: PlaybackView): string {
  if (!view.label) {
    return 'Belum ada lagu';
  }

  if (view.ended) {
    return 'Selesai';
  }

  return view.paused ? 'Paused' : 'Now Playing';
}

/** Judul YouTube bisa mengandung markdown/mention; netralkan sebelum masuk kartu. */
function safeLabel(label: string): string {
  return label.replace(/([\\`*_~|>[\]()<])/g, '\\$1');
}

function metaLine(view: PlaybackView): string {
  const parts: string[] = [];

  if (view.requester) {
    parts.push(`<@${view.requester}>`);
  }

  if (view.artist) {
    parts.push(view.artist);
  }

  const total = view.durationMs > 0 ? view.durationMs : 0;

  if (total > 0) {
    parts.push(formatDuration(total));
  }

  return parts.join(' · ');
}

function body(view: PlaybackView): string {
  if (!view.label) {
    return '### Belum ada lagu\nTag `/play-song play` buat mulai.';
  }

  const title = view.url
    ? `**[${safeLabel(view.label)}](${view.url})**`
    : `**${safeLabel(view.label)}**`;
  const meta = metaLine(view);
  const lines = [`### ${headline(view)}`, title];

  if (meta) {
    lines.push(meta);
  }

  if (view.queueLength > 0) {
    lines.push(`-# ${view.queueLength} lagu di antrean`);
  }

  return lines.join('\n');
}

export function buildPlaybackContainer(
  view: PlaybackView,
  options: { controls?: boolean } = {},
): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(SPOTIFY_GREEN);

  // SectionBuilder.toJSON() di @discordjs/builders 14.28 selalu memvalidasi
  // accessory; section tanpa accessory selalu gagal. Jadi Section hanya dipakai
  // kalau memang ada gambar, selain itu text display langsung ke container.
  if (view.cover) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents((text) => text.setContent(body(view)))
        .setThumbnailAccessory((thumbnail) => thumbnail.setURL(view.cover as string)),
    );
  } else {
    container.addTextDisplayComponents((text) => text.setContent(body(view)));
  }

  if (view.label && view.durationMs > 0) {
    container.addTextDisplayComponents((text) =>
      text.setContent(
        `${progressBar(view.positionMs, view.durationMs)} ${formatDuration(view.positionMs)} / ${formatDuration(view.durationMs)}`,
      ),
    );
  }

  container.addSeparatorComponents(new SeparatorBuilder());

  if (options.controls === false) {
    return container;
  }

  for (const row of buildPlaybackControls(view)) {
    container.addActionRowComponents(row);
  }

  return container;
}

/** Detail lengkap untuk journal: stack plus properti yang ditolak validator. */
export function describeComponentFailure(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }

  const bag = error as Error & { errors?: unknown };
  const extra = bag.errors ? ` errors=${JSON.stringify(bag.errors)}` : '';

  return `${error.name}: ${error.message}${extra}${error.stack ? `\n${error.stack}` : ''}`;
}

export function buildPlaybackControls(view: PlaybackView): ActionRowBuilder<ButtonBuilder>[] {
  const idle = !view.label;

  // Label teks, bukan emoji: simbol di atas monokrom, jadi tidak bergantung
  // pada rendering emoji Discord (dan tidak kena validasi emoji yang ketat).
  const button = (id: string, icon: string, style: ButtonStyle, disabled = false) =>
    new ButtonBuilder()
      .setCustomId(`${CONTROL_PREFIX}:${id}`)
      .setLabel(icon)
      .setStyle(style)
      .setDisabled(disabled);

  const first = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button('prev', ICON.previous, ButtonStyle.Secondary, !view.canPrevious || idle),
    button('toggle', view.playing ? ICON.pause : ICON.play, ButtonStyle.Primary, idle),
    button('next', ICON.next, ButtonStyle.Secondary, !view.canNext || idle),
    button('stop', ICON.stop, ButtonStyle.Danger, idle),
  );

  const second = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button('loop', ICON.loop, view.repeat ? ButtonStyle.Success : ButtonStyle.Secondary),
    button('replay', ICON.replay, ButtonStyle.Secondary, idle),
    button('shuffle', ICON.shuffle, view.shuffle ? ButtonStyle.Success : ButtonStyle.Secondary),
    button(
      'like',
      view.liked ? ICON.like : ICON.unlike,
      view.liked ? ButtonStyle.Success : ButtonStyle.Secondary,
      idle,
    ),
  );

  return [first, second];
}

export function buildNoticeContainer(
  content: string,
  accent: number = SPOTIFY_GREEN,
): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(accent)
    .addTextDisplayComponents((text) => text.setContent(content));
}
