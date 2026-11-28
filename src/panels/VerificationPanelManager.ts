import { Client, Guild } from 'discord.js';
import { PanelManager, PanelPayload } from './PanelManager';
import { PanelStateStore } from '../storage/PanelStateStore';
import { VerificationViews } from '../ui/VerificationViews';

export class VerificationPanelManager extends PanelManager {
  constructor(
    client: Client,
    guildId: string,
    channelId: string,
    stateStore: PanelStateStore,
    private readonly views: VerificationViews,
  ) {
    super(client, guildId, channelId, stateStore);
  }

  protected buildPayload(guild: Guild): PanelPayload {
    return {
      embeds: [this.views.panel(guild)],
      components: [this.views.row()],
    };
  }
}
