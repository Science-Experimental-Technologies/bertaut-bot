import { Listener } from '@sapphire/framework';
import { Events } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';

export interface ChannelDeleteDeps {
  tickets: Pick<Services['tickets'], 'handleChannelDelete'>;
}

export function runChannelDelete(deps: ChannelDeleteDeps, channelId: string): Promise<void> {
  return deps.tickets.handleChannelDelete(channelId);
}

export class ChannelDeleteListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.ChannelDelete });
  }

  async run(channel: { id: string }): Promise<void> {
    await runChannelDelete(currentClient().services, channel.id);
  }
}
