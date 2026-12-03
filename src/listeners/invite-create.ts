import { Listener } from '@sapphire/framework';
import { Events, type Invite } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';

export interface InviteCreateDeps {
  invites: Pick<Services['invites'], 'handleCreate'>;
}

export function runInviteCreate(deps: InviteCreateDeps, invite: Invite): void {
  deps.invites.handleCreate(invite);
}

export class InviteCreateListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.InviteCreate });
  }

  run(invite: Invite): void {
    runInviteCreate(currentClient().services, invite);
  }
}
