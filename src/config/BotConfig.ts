import { parseEnv } from './schema';

export class BotConfig {
  readonly token: string;
  readonly clientId: string;
  readonly guildId: string;
  readonly ticketPanelChannelId: string;
  readonly ticketCategoryId: string;
  readonly logChannelId: string;
  readonly verifyChannelId: string;
  readonly verifyRoleId: string;
  readonly tamuRoleId: string;
  readonly generalChannelId: string;
  readonly staffRoleIds: string[];
  readonly staffPingRoleIds: string[];
  readonly commandRoleId: string;
  readonly dataDir: string;
  readonly pokowiEnabled: boolean;
  readonly pokowiChannelId: string;
  readonly pokowiPrefix: string;
  readonly pokowiCooldownMs: number;
  readonly pokowiMemoryLimit: number;
  readonly pokowiMessageCharLimit: number;
  readonly pokowiTotalCharLimit: number;
  readonly pokowiApiUrl: string;
  readonly pokowiApiKey: string;
  readonly pokowiModel: string;
  readonly pokowiMaxTokens: number;
  readonly pokowiProvider: 'pollinations' | 'opencode';
  readonly pokowiOpenCodeBin: string;
  readonly pokowiOpenCodeProxy: string;
  readonly pokowiOpenCodeTimeoutMs: number;
  readonly pokowiOpenCodeAgent: string;
  readonly pokowiOpenCodeFallbackModel: string;
  readonly pokowiFallbackProvider: 'pollinations' | 'none';
  readonly pokowiFallbackModel: string;
  readonly keepaliveUnit: string;
  readonly logLevel: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const parsed = parseEnv(env);

    this.token = parsed.token;
    this.clientId = parsed.clientId;
    this.guildId = parsed.guildId;
    this.ticketPanelChannelId = parsed.ticketPanelChannelId;
    this.ticketCategoryId = parsed.ticketCategoryId;
    this.logChannelId = parsed.logChannelId;
    this.verifyChannelId = parsed.verifyChannelId;
    this.verifyRoleId = parsed.verifyRoleId;
    this.tamuRoleId = parsed.tamuRoleId;
    this.generalChannelId = parsed.generalChannelId;
    this.staffRoleIds = parsed.staffRoleIds;
    this.staffPingRoleIds = parsed.staffPingRoleIds;
    this.commandRoleId = parsed.commandRoleId;
    this.dataDir = parsed.dataDir;
    this.pokowiEnabled = parsed.pokowiEnabled;
    this.pokowiChannelId = parsed.pokowiChannelId;
    this.pokowiPrefix = parsed.pokowiPrefix;
    this.pokowiCooldownMs = parsed.pokowiCooldownMs;
    this.pokowiMemoryLimit = parsed.pokowiMemoryLimit;
    this.pokowiMessageCharLimit = parsed.pokowiMessageCharLimit;
    this.pokowiTotalCharLimit = parsed.pokowiTotalCharLimit;
    this.pokowiApiUrl = parsed.pokowiApiUrl;
    this.pokowiApiKey = parsed.pokowiApiKey;
    this.pokowiModel = parsed.pokowiModel;
    this.pokowiMaxTokens = parsed.pokowiMaxTokens;
    this.pokowiProvider = parsed.pokowiProvider;
    this.pokowiOpenCodeBin = parsed.pokowiOpenCodeBin;
    this.pokowiOpenCodeProxy = parsed.pokowiOpenCodeProxy;
    this.pokowiOpenCodeTimeoutMs = parsed.pokowiOpenCodeTimeoutMs;
    this.pokowiOpenCodeAgent = parsed.pokowiOpenCodeAgent;
    this.pokowiOpenCodeFallbackModel = parsed.pokowiOpenCodeFallbackModel;
    this.pokowiFallbackProvider = parsed.pokowiFallbackProvider;
    this.pokowiFallbackModel = parsed.pokowiFallbackModel;
    this.keepaliveUnit = parsed.keepaliveUnit;
    this.logLevel = parsed.logLevel;
  }
}
