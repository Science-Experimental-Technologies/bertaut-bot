import path from 'node:path';
import type { ILogger } from '@sapphire/framework';
import { getVoiceConnection } from '@discordjs/voice';
import { Client, Routes } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { ChatTier, FallbackChatClient } from '../features/chat/clients/fallback.client';
import { OpenCodeCliClient } from '../features/chat/clients/opencode-cli.client';
import { OpenAICompatibleClient } from '../features/chat/clients/openai-compatible.client';
import type { ChatCompletionClient } from '../features/chat/types';
import { BertautService } from '../features/chat/bertaut.service';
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
import { StayVcService } from '../features/voice/stay-vc.service';
import { StayVcStore } from '../features/voice/stay-vc.store';
import { DiscordVoiceConnector } from '../features/voice/stay-vc.connector';
import { applySelfVoiceState } from '../features/voice/voice-state';
import { SpotifyApi } from '../features/spotify/spotify.api';
import { SpotifyDaemon } from '../features/spotify/spotify.daemon';
import { SpotifyService } from '../features/spotify/spotify.service';
import { LikeStore } from '../features/spotify/spotify.likes';
import { YtDlpSource } from '../features/spotify/spotify.ytdlp';
import { SpotifyCatalog } from '../features/spotify/spotify.catalog';
import { SpotifyPanel } from '../features/spotify/spotify.panel';
import { VoiceStatusSync } from '../features/spotify/spotify.voice-status';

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
  bertaut: BertautService;
  stayVc: StayVcService;
  spotify: SpotifyService;
  spotifyPanel: SpotifyPanel;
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
    bin: config.bertautOpenCodeBin,
    proxyUrl: config.bertautOpenCodeProxy || undefined,
    timeoutMs: config.bertautOpenCodeTimeoutMs,
    agent: config.bertautOpenCodeAgent,
  });
  const pollinations = new OpenAICompatibleClient(config.bertautApiUrl, config.bertautApiKey);

  const tiers: ChatTier[] = [{ client: openCode, model: config.bertautModel }];
  if (config.bertautOpenCodeFallbackModel) {
    tiers.push({ client: openCode, model: config.bertautOpenCodeFallbackModel });
  }
  if (config.bertautFallbackProvider === 'pollinations') {
    tiers.push({ client: pollinations, model: config.bertautFallbackModel });
  }

  const ai: ChatCompletionClient =
    config.bertautProvider === 'opencode'
      ? tiers.length > 1
        ? new FallbackChatClient(tiers)
        : openCode
      : pollinations;

  const bertaut = new BertautService({ config, ai, logger: staffLogger });

  const stayVc = new StayVcService({
    guildId: config.guildId,
    store: new StayVcStore(path.join(config.dataDir, 'stay-vc.json')),
    connector: new DiscordVoiceConnector(client),
    logger: client.logger,
  });

  // Discord membatasi edit status channel (~2 per 10 menit), jadi semua
  // perubahan lagu masuk ke satu antrean dengan interval aman.
  const voiceStatus = config.spotifyVcStatus
    ? new VoiceStatusSync({
        logger: client.logger,
        intervalMs: config.spotifyVcStatusIntervalMs,
        resolveChannel: () => {
          const channelId = getVoiceConnection(config.guildId)?.joinConfig.channelId;

          if (!channelId || !client.channels.cache.has(channelId)) {
            return null;
          }

          // discord.js 14.28 belum punya VoiceChannel#setStatus, jadi route REST-nya
          // dipanggil langsung. Butuh izin Manage Channels di channel itu.
          return {
            setStatus: (status) =>
              client.rest.put(`${Routes.channel(channelId)}/voice-status`, { body: { status } }),
          };
        },
      })
    : undefined;

  const spotify = new SpotifyService({
    enabled: config.spotifyEnabled,
    guildId: config.guildId,
    pipePath: config.spotifyPipePath,
    ffmpegBin: config.spotifyFfmpegBin,
    bitrate: config.spotifyBitrate,
    api: new SpotifyApi({
      host: config.spotifyApiHost,
      port: config.spotifyApiPort,
      logger: client.logger,
    }),
    daemon: new SpotifyDaemon({
      bin: config.spotifyBin,
      configDir: config.spotifyConfigDir,
      pipePath: config.spotifyPipePath,
      deviceName: config.spotifyDeviceName,
      bitrate: config.spotifyBitrate,
      apiHost: config.spotifyApiHost,
      apiPort: config.spotifyApiPort,
      logger: client.logger,
    }),
    ytdlp: new YtDlpSource({
      bin: config.spotifyYtdlpBin,
      ffmpegBin: config.spotifyFfmpegBin,
      bitrate: Math.min(config.spotifyBitrate, 160),
      logger: client.logger,
    }),
    likes: new LikeStore(path.join(config.dataDir, 'spotify-likes.json')),
    catalog: new SpotifyCatalog({
      clientId: config.spotifyClientId,
      clientSecret: config.spotifyClientSecret,
      market: 'ID',
      logger: client.logger,
    }),
    setLive: (live) => {
      applySelfVoiceState(client, config.guildId, live);
    },
    voiceStatus,
    logger: client.logger,
  });

  const spotifyPanel = new SpotifyPanel(spotify, client.logger);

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
    bertaut,
    stayVc,
    spotify,
    spotifyPanel,
    staffLogger,
    panels: { ticket: ticketPanel, verification: verificationPanel },
  };
}
