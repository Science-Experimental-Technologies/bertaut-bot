import path from 'node:path';
import {
  ActivityType,
  ApplicationCommand,
  Client,
  Events,
  GatewayIntentBits,
  Guild,
} from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { InteractionRouter } from './InteractionRouter';
import { JsonStore } from '../storage/JsonStore';
import { TicketMap, TicketRepository } from '../storage/TicketRepository';
import { PanelStateStore } from '../storage/PanelStateStore';
import { StaffLogger } from '../services/StaffLogger';
import { TicketService } from '../services/TicketService';
import { VerificationService } from '../services/VerificationService';
import { TicketViews } from '../ui/TicketViews';
import { VerificationViews } from '../ui/VerificationViews';
import { TicketPanelManager } from '../panels/TicketPanelManager';
import { VerificationPanelManager } from '../panels/VerificationPanelManager';
import { PingCommand } from '../commands/PingCommand';
import { InfoCommand } from '../commands/InfoCommand';
import { ServerInfoCommand } from '../commands/ServerInfoCommand';
import { ChatbotStatusCommand } from '../commands/ChatbotStatusCommand';
import { TicketPanelCommand } from '../commands/TicketPanelCommand';
import { VerificationPanelCommand } from '../commands/VerificationPanelCommand';
import {
  ChatCompletionClient,
  OpenAICompatibleClient,
} from '../chat/OpenAICompatibleClient';
import { OpenCodeCliClient } from '../chat/OpenCodeCliClient';
import { ChatTier, FallbackChatClient } from '../chat/FallbackChatClient';
import { PokowiChatService } from '../chat/PokowiChatService';
import { buildCommandPermissions, COMMAND_ROLE_NAME } from '../commands/CommandAccess';

export class BertautBot {
  private readonly client: Client;
  private readonly router: InteractionRouter;
  private readonly ticketPanel: TicketPanelManager;
  private readonly verificationPanel: VerificationPanelManager;
  private readonly ticketService: TicketService;
  private readonly pokowiChat: PokowiChatService;

  constructor(private readonly config: BotConfig) {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
      ],
    });

    const ticketStore = new JsonStore<TicketMap>(
      path.join(config.dataDir, 'tickets.json'),
      () => ({}),
    );
    const tickets = new TicketRepository(ticketStore);
    const panelStore = new PanelStateStore(path.join(config.dataDir, 'panel.json'));
    const verificationPanelStore = new PanelStateStore(
      path.join(config.dataDir, 'verification-panel.json'),
    );

    const logger = new StaffLogger(this.client, config.logChannelId);
    const ticketViews = new TicketViews();
    const verificationViews = new VerificationViews(config.ticketPanelChannelId);

    this.ticketService = new TicketService(config, tickets, logger, ticketViews);
    const verificationService = new VerificationService(config, logger);

    const openCode = new OpenCodeCliClient({
      bin: config.pokowiOpenCodeBin,
      proxyUrl: config.pokowiOpenCodeProxy || undefined,
      timeoutMs: config.pokowiOpenCodeTimeoutMs,
      agent: config.pokowiOpenCodeAgent,
    });
    const pollinations = new OpenAICompatibleClient(config.pokowiApiUrl, config.pokowiApiKey);

    const tiers: ChatTier[] = [
      { client: openCode, model: config.pokowiModel },
    ];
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

    this.pokowiChat = new PokowiChatService(config, this.client, ai, logger);

    this.ticketPanel = new TicketPanelManager(
      this.client,
      config.guildId,
      config.ticketPanelChannelId,
      panelStore,
      ticketViews,
    );
    this.verificationPanel = new VerificationPanelManager(
      this.client,
      config.guildId,
      config.verifyChannelId,
      verificationPanelStore,
      verificationViews,
    );

    this.router = new InteractionRouter(
      this.ticketService,
      verificationService,
      config.commandRoleId,
    );
    this.router.register(
      new PingCommand(),
      new InfoCommand(),
      new ServerInfoCommand(),
      new ChatbotStatusCommand(config, this.pokowiChat),
      new TicketPanelCommand(this.ticketPanel),
      new VerificationPanelCommand(this.verificationPanel),
    );

    this.registerEvents();
  }

  async start(): Promise<void> {
    if (!this.config.token) {
      throw new Error('DISCORD_TOKEN is not set');
    }

    await this.client.login(this.config.token);
  }

  private registerEvents(): void {
    this.client.once(Events.ClientReady, (readyClient) => {
      void this.onReady(readyClient);
    });

    this.client.on(Events.InteractionCreate, (interaction) => {
      void this.router.handle(interaction);
    });

    this.client.on(Events.MessageCreate, (message) => {
      void this.pokowiChat.handle(message);
    });

    this.client.on(Events.ChannelDelete, (channel) => {
      this.ticketService.handleChannelDelete(channel);
    });

    this.client.on(Events.Error, (error) => {
      console.error('Discord client error:', error);
    });

    process.once('SIGINT', () => this.shutdown('SIGINT'));
    process.once('SIGTERM', () => this.shutdown('SIGTERM'));
  }

  private async onReady(readyClient: Client<true>): Promise<void> {
    console.log(`✅ Logged in as ${readyClient.user.tag}`);
    readyClient.user.setActivity('ngobrol di #general', {
      type: ActivityType.Watching,
    });

    if (this.config.pokowiEnabled) {
      console.log(`✅ Pokowi chat ready (channel ${this.config.pokowiChannelId})`);
    }

    try {
      const guild = await readyClient.guilds.fetch(this.config.guildId);
      const registered = await guild.commands.set(this.router.commandData);
      console.log(`✅ Registered ${this.router.commandCount} slash commands`);
      await this.syncCommandPermissions(guild, [...registered.values()]);

      await this.ticketPanel.ensure(false);
      console.log('✅ Ticket panel ready');

      await this.verificationPanel.ensure(false);
      console.log('✅ Verification panel ready');

      const removed = await this.ticketService.cleanupStale(guild);

      if (removed > 0) {
        console.log(`🧹 Removed ${removed} stale ticket record(s)`);
      }
    } catch (error) {
      console.error('❌ Startup error:', error);
    }
  }

  private async syncCommandPermissions(
    guild: Guild,
    commands: ApplicationCommand[],
  ): Promise<void> {
    if (commands.length === 0) {
      return;
    }

    try {
      const applicationId = guild.client.application?.id ?? this.config.clientId;

      await guild.client.rest.put(
        `/applications/${applicationId}/guilds/${guild.id}/commands/permissions`,
        {
          body: buildCommandPermissions(
            commands.map((command) => command.id),
            guild.roles.everyone.id,
            this.config.commandRoleId,
          ),
        },
      );

      console.log(`✅ Slash commands restricted to the ${COMMAND_ROLE_NAME} role`);
    } catch (error) {
      console.warn(`⚠️ Could not restrict slash commands to ${COMMAND_ROLE_NAME}:`, error);
    }
  }

  private shutdown(signal: string): void {
    console.log(`Received ${signal}, shutting down…`);
    void this.client.destroy().finally(() => process.exit(0));
  }
}
