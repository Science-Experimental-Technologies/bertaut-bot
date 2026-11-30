import { Listener } from '@sapphire/framework';
import { Events } from 'discord.js';
import { currentClient } from '../client';

export class ErrorListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.Error });
  }

  run(error: Error): void {
    currentClient().logger.error('Discord client error', error);
  }
}
