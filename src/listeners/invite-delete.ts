import { Listener } from '@sapphire/framework';
import { Events, type Invite } from 'discord.js';
import { currentClient } from '../client';
import type { Services } from '../core/services';

export interface InviteDeleteDeps {
  invites: Pick<Services['invites'], 'handleDelete'>;
}

export function runInviteDelete(deps: InviteDeleteDeps, invite: Invite): void {
  deps.invites.handleDelete(invite);
}

export class InviteDeleteListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, event: Events.InviteDelete });
  }

  run(invite: Invite): void {
    runInviteDelete(currentClient().services, invite);
  }
}
