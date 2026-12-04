import { MessageFlags, type Client, type Guild } from 'discord.js';
import {
  PanelManager,
  type PanelDescriptor,
  type PanelLogger,
  type PanelPayload,
} from '../../core/panel.manager';
import { PanelStateStore } from '../tickets/panel.state';
import { VerificationViews } from './verification.views';

export class VerificationPanelManager extends PanelManager {
  constructor(
    client: Client,
    descriptor: PanelDescriptor,
    state: PanelStateStore,
    logger: PanelLogger,
    private readonly views: VerificationViews,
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
