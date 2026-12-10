import { Listener } from '@sapphire/framework';
import { Events, MessageFlags, type ButtonInteraction } from 'discord.js';
import { currentClient } from '../client';
import type { PlaybackView, SpotifyService } from '../features/spotify/spotify.service';
import { describeSpotifyError } from '../features/spotify/spotify.api';
import { buildPlaybackContainer, CONTROL_PREFIX, describeComponentFailure } from '../features/spotify/spotify.view';

export type PlaySongButtonAction =
  | 'prev'
  | 'next'
  | 'toggle'
  | 'stop'
  | 'loop'
  | 'replay'
  | 'shuffle'
  | 'like';

export type PlaySongButtonDeps = Pick<
  SpotifyService,
  | 'view'
  | 'pause'
  | 'resume'
  | 'next'
  | 'previous'
  | 'replay'
  | 'stopPlayback'
  | 'toggleRepeat'
  | 'toggleShuffle'
  | 'toggleLike'
>;

const ACTIONS: readonly PlaySongButtonAction[] = [
  'prev',
  'next',
  'toggle',
  'stop',
  'loop',
  'replay',
  'shuffle',
  'like',
];

const LEGACY: Record<string, PlaySongButtonAction> = { skip: 'next' };

export function parsePlaySongButton(customId: string): PlaySongButtonAction | null {
  if (!customId.startsWith(`${CONTROL_PREFIX}:`)) {
    return null;
  }

  const raw = customId.slice(CONTROL_PREFIX.length + 1);
  const action = LEGACY[raw] ?? raw;

  return ACTIONS.includes(action as PlaySongButtonAction)
    ? (action as PlaySongButtonAction)
    : null;
}

export async function runPlaySongButton(
  spotify: PlaySongButtonDeps,
  action: PlaySongButtonAction,
): Promise<PlaybackView> {
  switch (action) {
    case 'toggle': {
      const current = await spotify.view();

      if (current.paused) {
        await spotify.resume();
      } else {
        await spotify.pause();
      }

      break;
    }
    case 'prev': {
      await spotify.previous();
      break;
    }
    case 'next': {
      await spotify.next();
      break;
    }
    case 'replay': {
      await spotify.replay();
      break;
    }
    case 'stop': {
      await spotify.stopPlayback();
      break;
    }
    case 'loop': {
      await spotify.toggleRepeat();
      break;
    }
    case 'shuffle': {
      await spotify.toggleShuffle();
      break;
    }
    case 'like': {
      await spotify.toggleLike();
      break;
    }
  }

  return spotify.view();
}

export class PlaySongButtonsListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.InteractionCreate });
  }

  async run(interaction: ButtonInteraction): Promise<void> {
    if (!interaction.isButton()) {
      return;
    }

    const action = parsePlaySongButton(interaction.customId);

    if (!action) {
      return;
    }

    try {
      const view = await runPlaySongButton(currentClient().services.spotify, action);

      try {
        await interaction.update({
          components: [buildPlaybackContainer(view)],
          allowedMentions: { parse: [] },
        });
      } catch (error) {
        this.container.logger.warn(`play-song panel gagal: ${describeComponentFailure(error)}`);
        await interaction.update({
          components: [buildPlaybackContainer(view, { controls: false })],
          allowedMentions: { parse: [] },
        });
      }

      currentClient().services.spotifyPanel.attach(interaction.message);
    } catch (error) {
      await interaction.reply({
        content: describeSpotifyError(error),
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    }
  }
}
