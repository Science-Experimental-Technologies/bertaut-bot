import path from 'node:path';

const DEFAULT_STAFF_ROLE_IDS = [
  '1520346967874473995',
  '1520346966125711390',
  '1520346963399282700',
  '1520346961952374896',
  '1520346959880126534',
  '1520346958164791306',
  '1520346955681763451',
  '1520346953358245929',
  '1520346951743180881',
];

const DEFAULT_STAFF_PING_ROLE_IDS = [
  '1520346967874473995',
  '1520346966125711390',
];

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

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.token = (env.DISCORD_TOKEN ?? '').trim();
    this.clientId = (env.CLIENT_ID ?? '').trim();
    this.guildId = env.GUILD_ID?.trim() || '1400099555391045715';
    this.ticketPanelChannelId = env.TICKET_PANEL_CHANNEL_ID?.trim() || '1565414494627176629';
    this.ticketCategoryId = env.TICKET_CATEGORY_ID?.trim() || '1565414176523030578';
    this.logChannelId = env.TICKET_LOG_CHANNEL_ID?.trim() || '1576140581980217354';
    this.verifyChannelId = env.VERIFY_CHANNEL_ID?.trim() || '1520346994470686801';
    this.verifyRoleId = env.VERIFY_ROLE_ID?.trim() || '1520346871787425792';
    this.tamuRoleId = env.TAMU_ROLE_ID?.trim() || '1520346869681623100';
    this.generalChannelId = env.GENERAL_CHANNEL_ID?.trim() || '1520347001043157062';
    this.staffRoleIds = this.parseIdList(env.TICKET_STAFF_ROLE_IDS, DEFAULT_STAFF_ROLE_IDS);
    this.staffPingRoleIds = this.parseIdList(env.TICKET_STAFF_PING_ROLE_IDS, DEFAULT_STAFF_PING_ROLE_IDS);
    this.commandRoleId = env.COMMAND_ROLE_ID?.trim() || '1520346967874473995';
    this.dataDir = path.resolve(process.cwd(), env.DATA_DIR?.trim() || 'data');
    this.pokowiEnabled = this.parseBoolean(env.POKOWI_ENABLED, true);
    this.pokowiChannelId = env.POKOWI_CHANNEL_ID?.trim() || this.generalChannelId;
    this.pokowiPrefix = env.POKOWI_PREFIX?.trim() || 'Pokowi';
    this.pokowiCooldownMs = this.parseNumber(env.POKOWI_COOLDOWN_MS, 10_000, 1_000, 600_000);
    this.pokowiMemoryLimit = this.parseNumber(env.POKOWI_MEMORY_LIMIT, 50, 1, 200);
    this.pokowiMessageCharLimit = this.parseNumber(
      env.POKOWI_MESSAGE_CHAR_LIMIT,
      5_000,
      100,
      50_000,
    );
    this.pokowiTotalCharLimit = this.parseNumber(
      env.POKOWI_TOTAL_CHAR_LIMIT,
      40_000,
      1_000,
      200_000,
    );
    this.pokowiApiUrl =
      env.POKOWI_API_URL?.trim() || 'https://text.pollinations.ai/openai';
    this.pokowiApiKey = (env.POKOWI_API_KEY ?? '').trim();
    this.pokowiProvider =
      (env.POKOWI_PROVIDER ?? '').trim().toLowerCase() === 'opencode'
        ? 'opencode'
        : 'pollinations';
    this.pokowiOpenCodeBin = env.POKOWI_OPENCODE_BIN?.trim() || 'opencode';
    const proxyRaw = env.POKOWI_OPENCODE_PROXY;
    this.pokowiOpenCodeProxy =
      proxyRaw === undefined ? 'http://127.0.0.1:41987' : proxyRaw.trim();
    this.pokowiOpenCodeAgent = env.POKOWI_OPENCODE_AGENT?.trim() || 'pokowi';
    this.pokowiOpenCodeFallbackModel = (env.POKOWI_OPENCODE_FALLBACK_MODEL ?? '').trim();
    this.pokowiFallbackProvider =
      (env.POKOWI_FALLBACK_PROVIDER ?? '').trim().toLowerCase() === 'none'
        ? 'none'
        : 'pollinations';
    this.pokowiFallbackModel = env.POKOWI_FALLBACK_MODEL?.trim() || 'openai-fast';
    this.keepaliveUnit = env.INSTABOX_KEEPALIVE_UNIT?.trim() || 'instabox-keepalive';
    this.pokowiOpenCodeTimeoutMs = this.parseNumber(
      env.POKOWI_OPENCODE_TIMEOUT_MS,
      180_000,
      10_000,
      600_000,
    );
    this.pokowiModel =
      env.POKOWI_MODEL?.trim() ||
      (this.pokowiProvider === 'opencode'
        ? 'opencode/deepseek-v4.1-flash-free#high'
        : 'openai-fast');
    this.pokowiMaxTokens = this.parseNumber(env.POKOWI_MAX_TOKENS, 300, 16, 4_000);
  }

  private parseIdList(value: string | undefined, fallback: readonly string[]): string[] {
    const raw = (value ?? '').trim();
    const source = raw.length > 0 ? raw.split(',') : [...fallback];
    return source.map((id) => id.trim()).filter((id) => id.length > 0);
  }

  private parseBoolean(value: string | undefined, fallback: boolean): boolean {
    const raw = (value ?? '').trim().toLowerCase();

    if (!raw) {
      return fallback;
    }

    return !['0', 'false', 'no', 'off'].includes(raw);
  }

  private parseNumber(
    value: string | undefined,
    fallback: number,
    min: number,
    max: number,
  ): number {
    const parsed = Number.parseInt((value ?? '').trim(), 10);

    if (!Number.isFinite(parsed)) {
      return fallback;
    }

    return Math.min(max, Math.max(min, parsed));
  }
}
