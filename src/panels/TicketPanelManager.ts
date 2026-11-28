import { Client, Guild } from 'discord.js';
import { PanelManager, PanelPayload } from './PanelManager';
import { PanelStateStore } from '../storage/PanelStateStore';
import { TicketViews } from '../ui/TicketViews';

export class TicketPanelManager extends PanelManager {
  constructor(
    client: Client,
    guildId: string,
    channelId: string,
    stateStore: PanelStateStore,
    private readonly views: TicketViews,
  ) {
    super(client, guildId, channelId, stateStore);
  }

  protected buildPayload(guild: Guild): PanelPayload {
    return {
      embeds: [this.views.panel(guild)],
      components: [this.views.panelRow()],
    };
  }
}
