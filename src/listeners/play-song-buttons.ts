import { Listener } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { Events } from 'discord.js';
import { currentClient } from '../client';
import type { PlaybackView, SpotifyService } from '../features/spotify/spotify.service';
import { describeSpotifyError } from '../features/spotify/spotify.api';
import { buildPlaybackControls, buildPlaybackEmbed, CONTROL_PREFIX } from '../features/spotify/spotify.view';

export type PlaySongButtonAction = 'toggle' | 'skip' | 'stop';

export type PlaySongButtonDeps = Pick<
  SpotifyService,
  'view' | 'pause' | 'resume' | 'skip' | 'stopPlayback'
>;

const ACTIONS: readonly PlaySongButtonAction[] = ['toggle', 'skip', 'stop'];

export function parsePlaySongButton(customId: string): PlaySongButtonAction | null {
  if (!customId.startsWith(`${CONTROL_PREFIX}:`)) {
    return null;
  }

  const action = customId.slice(CONTROL_PREFIX.length + 1);

  return ACTIONS.includes(action as PlaySongButtonAction)
    ? (action as PlaySongButtonAction)
    : null;
}

export async function runPlaySongButton(
  spotify: PlaySongButtonDeps,
  action: PlaySongButtonAction,
): Promise<PlaybackView> {
  if (action === 'toggle') {
    const current = await spotify.view();

    if (current.paused) {
      await spotify.resume();
    } else {
      await spotify.pause();
    }

    return spotify.view();
  }

  if (action === 'skip') {
    await spotify.skip();
    return spotify.view();
  }

  await spotify.stopPlayback();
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

      await interaction.update({
        embeds: [buildPlaybackEmbed(view)],
        components: [buildPlaybackControls(view)],
      });
    } catch (error) {
      await interaction.reply({ content: describeSpotifyError(error) });
    }
  }
}
