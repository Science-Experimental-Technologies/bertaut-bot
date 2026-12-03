import { MessageFlags, type Client, type Guild } from 'discord.js';
import {
  PanelManager,
  type PanelDescriptor,
  type PanelLogger,
  type PanelPayload,
} from '../../core/panel.manager';
import { PanelStateStore } from './panel.state';
import { TicketViews } from './ticket.views';

export class TicketPanelManager extends PanelManager {
  constructor(
    client: Client,
    descriptor: PanelDescriptor,
    state: PanelStateStore,
    logger: PanelLogger,
    private readonly views: TicketViews,
  ) {
    super(client, descriptor, state, logger);
  }

  protected buildPayload(guild: Guild): PanelPayload {
    return {
      flags: MessageFlags.IsComponentsV2,
      components: [this.views.panel(guild)],
    };
  }
}
