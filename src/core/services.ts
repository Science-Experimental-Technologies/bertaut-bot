import path from 'node:path';
import type { ILogger } from '@sapphire/framework';
import { Client } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { ChatTier, FallbackChatClient } from '../features/chat/clients/fallback.client';
import { OpenCodeCliClient } from '../features/chat/clients/opencode-cli.client';
import { OpenAICompatibleClient } from '../features/chat/clients/openai-compatible.client';
import type { ChatCompletionClient } from '../features/chat/types';
import { PokowiService } from '../features/chat/pokowi.service';
import { StaffLogger } from '../shared/staff-logger';
import { VerificationService } from '../features/verification/verification.service';
import { JsonRepository } from './repository';
import { TicketRepository } from '../features/tickets/ticket.repository';
import { TicketService } from '../features/tickets/ticket.service';
import { TicketViews } from '../features/tickets/ticket.views';
import { ticketSchema } from '../features/tickets/ticket.schema';
import { PanelStateStore } from '../features/tickets/panel.state';
import { TicketPanelManager } from '../features/tickets/ticket.panel.manager';
import { VerificationPanelManager } from '../features/verification/verification.panel.manager';
import { VerificationViews } from '../features/verification/verification.views';
import { InviteTracker } from '../features/welcome/invite.tracker';
import { WelcomeService } from '../features/welcome/welcome.service';
import { WelcomeViews } from '../features/welcome/welcome.views';
import { MemberCountService } from '../features/member-count/member-count.service';

export interface PanelServices {
  ticket: TicketPanelManager;
  verification: VerificationPanelManager;
}

export interface Services {
  tickets: TicketService;
  verification: VerificationService;
  welcome: WelcomeService;
  invites: InviteTracker;
  memberCount: MemberCountService;
  pokowi: PokowiService;
  staffLogger: StaffLogger;
  panels: PanelServices;
}

export interface ServicesClient extends Client {
  logger: ILogger;
}

export function createServices(config: BotConfig, client: ServicesClient): Services {
  const ticketStore = new JsonRepository(
    path.join(config.dataDir, 'tickets.json'),
    ticketSchema,
    client.logger,
  );
  const tickets = new TicketRepository(ticketStore);

  const staffLogger = new StaffLogger(client, config.logChannelId, client.logger);
  const ticketViews = new TicketViews();

  const ticketsService = new TicketService({
    config,
    repository: tickets,
    logger: staffLogger,
    views: ticketViews,
  });
  const verificationService = new VerificationService({ config, logger: staffLogger });
  const welcomeService = new WelcomeService({
    config: { welcomeChannelId: config.welcomeChannelId, tamuRoleId: config.tamuRoleId },
    views: new WelcomeViews({ verifyChannelId: config.verifyChannelId }),
  });
  const invites = new InviteTracker();
  const memberCount = new MemberCountService({
    config: {
      channelId: config.memberCountChannelId,
      categoryId: config.memberCountCategoryId,
      cooldownMs: config.memberCountCooldownMs,
    },
    logger: client.logger,
  });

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

  const pokowi = new PokowiService({ config, ai, logger: staffLogger });

  const ticketPanel = new TicketPanelManager(
    client,
    { name: 'ticket', guildId: config.guildId, channelId: config.ticketPanelChannelId },
    new PanelStateStore(path.join(config.dataDir, 'panel.json')),
    client.logger,
    ticketViews,
  );
  const verificationPanel = new VerificationPanelManager(
    client,
    { name: 'verification', guildId: config.guildId, channelId: config.verifyChannelId },
    new PanelStateStore(path.join(config.dataDir, 'verification-panel.json')),
    client.logger,
    new VerificationViews(config.ticketPanelChannelId),
  );

  return {
    tickets: ticketsService,
    verification: verificationService,
    welcome: welcomeService,
    invites,
    memberCount,
    pokowi,
    staffLogger,
    panels: { ticket: ticketPanel, verification: verificationPanel },
  };
}
