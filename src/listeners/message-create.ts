import { Listener } from '@sapphire/framework';
import { Events, type Message } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';

export interface MessageCreateDeps {
  bertaut: Pick<Services['bertaut'], 'handleMessage'>;
}

export function runMessageCreate(deps: MessageCreateDeps, message: Message): Promise<void> {
  return deps.bertaut.handleMessage(message);
}

export class MessageCreateListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.MessageCreate });
  }

  async run(message: Message): Promise<void> {
    await runMessageCreate(currentClient().services, message);
  }
}
