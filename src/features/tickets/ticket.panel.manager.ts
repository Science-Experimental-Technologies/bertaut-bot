import type { Client, Guild } from 'discord.js';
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
      embeds: [this.views.panel(guild)],
      components: [this.views.panelRow()],
    };
  }
}
