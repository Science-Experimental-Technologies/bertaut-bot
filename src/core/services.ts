import path from 'node:path';
import { Client } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { ChatTier, FallbackChatClient } from '../chat/FallbackChatClient';
import { OpenCodeCliClient } from '../chat/OpenCodeCliClient';
import { ChatCompletionClient, OpenAICompatibleClient } from '../chat/OpenAICompatibleClient';
import { PokowiChatService } from '../chat/PokowiChatService';
import { StaffLogger } from '../services/StaffLogger';
import { TicketService } from '../services/TicketService';
import { VerificationService } from '../services/VerificationService';
import { JsonStore } from '../storage/JsonStore';
import { TicketMap, TicketRepository } from '../storage/TicketRepository';
import { TicketViews } from '../ui/TicketViews';
import { PanelStateStore } from '../features/tickets/panel.state';
import { TicketPanelManager } from '../features/tickets/ticket.panel.manager';
import { VerificationPanelManager } from '../features/verification/verification.panel.manager';
import { VerificationViews } from '../features/verification/verification.views';

export interface PanelServices {
  ticket: TicketPanelManager;
  verification: VerificationPanelManager;
}

export interface Services {
  tickets: TicketService;
  verification: VerificationService;
  pokowi: PokowiChatService;
  staffLogger: StaffLogger;
  panels: PanelServices;
}

export function createServices(config: BotConfig, client: Client): Services {
  const ticketStore = new JsonStore<TicketMap>(
    path.join(config.dataDir, 'tickets.json'),
    () => ({}),
  );
  const tickets = new TicketRepository(ticketStore);

  const staffLogger = new StaffLogger(client, config.logChannelId);
  const ticketViews = new TicketViews();

  const ticketsService = new TicketService(config, tickets, staffLogger, ticketViews);
  const verificationService = new VerificationService(config, staffLogger);

  const openCode = new OpenCodeCliClient({
    bin: config.pokowiOpenCodeBin,
    proxyUrl: config.pokowiOpenCodeProxy || undefined,
    timeoutMs: config.pokowiOpenCodeTimeoutMs,
    agent: config.pokowiOpenCodeAgent,
  });
  const pollinations = new OpenAICompatibleClient(config.pokowiApiUrl, config.pokowiApiKey);

  const tiers: ChatTier[] = [{ client: openCode, model: config.pokowiModel }];
  if (config.pokowiOpenCodeFallbackModel) {
    tiers.push({ client: openCode, model: config.pokowiOpenCodeFallbackModel });
  }
  if (config.pokowiFallbackProvider === 'pollinations') {
    tiers.push({ client: pollinations, model: config.pokowiFallbackModel });
  }

  const ai: ChatCompletionClient =
    config.pokowiProvider === 'opencode'
      ? tiers.length > 1
        ? new FallbackChatClient(tiers)
        : openCode
      : pollinations;

  const pokowi = new PokowiChatService(config, client, ai, staffLogger);

  const panelLogger = {
    error: (message: unknown) => console.error('[panel]', message),
  };

  const ticketPanel = new TicketPanelManager(
    client,
    { name: 'ticket', guildId: config.guildId, channelId: config.ticketPanelChannelId },
    new PanelStateStore(path.join(config.dataDir, 'panel.json')),
    panelLogger,
    ticketViews,
  );
  const verificationPanel = new VerificationPanelManager(
    client,
    { name: 'verification', guildId: config.guildId, channelId: config.verifyChannelId },
    new PanelStateStore(path.join(config.dataDir, 'verification-panel.json')),
    panelLogger,
    new VerificationViews(config.ticketPanelChannelId),
  );

  return {
    tickets: ticketsService,
    verification: verificationService,
    pokowi,
    staffLogger,
    panels: { ticket: ticketPanel, verification: verificationPanel },
  };
}
