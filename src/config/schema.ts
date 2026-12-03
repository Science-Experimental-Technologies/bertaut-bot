import path from 'node:path';
import { z } from 'zod';

export const DEFAULT_STAFF_ROLE_IDS = ['1520346966125711390'];

export const DEFAULT_STAFF_PING_ROLE_IDS = ['1520346966125711390'];

export class ConfigError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid environment: ${issues.join('; ')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

function text(fallback: string) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : fallback));
}

function number(fallback: number, min: number, max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.coerce.number().int().min(min).max(max).default(fallback),
  );
}

function flag(fallback: boolean) {
  return z
    .string()
    .optional()
    .transform((value) => {
      const raw = (value ?? '').trim().toLowerCase();

      if (!raw) {
        return fallback;
      }

      return !['0', 'false', 'no', 'off'].includes(raw);
    });
}

function idList(fallback: readonly string[]) {
  return z
    .string()
    .optional()
    .transform((value) => {
      const raw = (value ?? '').trim();
      const source = raw.length > 0 ? raw.split(',') : [...fallback];

      return source.map((id) => id.trim()).filter((id) => id.length > 0);
    });
}

const envSchema = z
  .object({
    DISCORD_TOKEN: z.string().trim().min(1, 'wajib diisi'),
    CLIENT_ID: z.string().trim().min(1, 'wajib diisi'),
    GUILD_ID: text('1400099555391045715'),

    TICKET_PANEL_CHANNEL_ID: text('1565414494627176629'),
    TICKET_CATEGORY_ID: text('1565414176523030578'),
    TICKET_LOG_CHANNEL_ID: text('1576140581980217354'),
    TICKET_STAFF_ROLE_IDS: idList(DEFAULT_STAFF_ROLE_IDS),
    TICKET_STAFF_PING_ROLE_IDS: idList(DEFAULT_STAFF_PING_ROLE_IDS),
    COMMAND_ROLE_ID: text('1520346967874473995'),
    COMMAND_CATEGORY_ID: text('1543501888622829649'),

    VERIFY_CHANNEL_ID: text('1520346994470686801'),
    VERIFY_ROLE_ID: text('1520346871787425792'),
    TAMU_ROLE_ID: text('1520346869681623100'),
    WELCOME_CHANNEL_ID: text('1520346987105615983'),
    GENERAL_CHANNEL_ID: text('1520347001043157062'),
    MEMBER_COUNT_CHANNEL_ID: text(''),
    MEMBER_COUNT_CATEGORY_ID: text('1520346978431533069'),
    MEMBER_COUNT_COOLDOWN_MS: number(600_000, 60_000, 3_600_000),

    KEEPALIVE_STATUS_URL: text(''),
    KEEPALIVE_STATUS_TOKEN: text(''),

    DATA_DIR: z
      .string()
      .trim()
      .optional()
      .transform((value) =>
        path.resolve(process.cwd(), value && value.length > 0 ? value : 'data'),
      ),

    POKOWI_ENABLED: flag(true),
    POKOWI_CHANNEL_ID: z.string().optional(),
    POKOWI_PREFIX: text('Pokowi'),
    POKOWI_COOLDOWN_MS: number(10_000, 1_000, 600_000),
    POKOWI_MEMORY_LIMIT: number(50, 1, 200),
    POKOWI_MESSAGE_CHAR_LIMIT: number(5_000, 100, 50_000),
    POKOWI_TOTAL_CHAR_LIMIT: number(40_000, 1_000, 200_000),
    POKOWI_API_URL: text('https://text.pollinations.ai/openai'),
    POKOWI_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((value) => value ?? ''),
    POKOWI_MODEL: z.string().optional(),
    POKOWI_MAX_TOKENS: number(300, 16, 4_000),
    POKOWI_PROVIDER: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? '').trim().toLowerCase() === 'opencode' ? 'opencode' : 'pollinations',
      ),
    POKOWI_OPENCODE_BIN: text('opencode'),
    POKOWI_OPENCODE_PROXY: z
      .string()
      .optional()
      .transform((value) => (value === undefined ? 'http://127.0.0.1:41987' : value.trim())),
    POKOWI_OPENCODE_TIMEOUT_MS: number(180_000, 10_000, 600_000),
    POKOWI_OPENCODE_AGENT: text('pokowi'),
    POKOWI_OPENCODE_FALLBACK_MODEL: z
      .string()
      .optional()
      .transform((value) => (value ?? '').trim()),
    POKOWI_FALLBACK_PROVIDER: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? '').trim().toLowerCase() === 'none' ? 'none' : 'pollinations',
      ),
    POKOWI_FALLBACK_MODEL: text('openai-fast'),

    INSTABOX_KEEPALIVE_UNIT: text('instabox-keepalive'),
    LOG_LEVEL: text('info'),
  })
  .transform((c) => ({
    token: c.DISCORD_TOKEN,
    clientId: c.CLIENT_ID,
    guildId: c.GUILD_ID,
    ticketPanelChannelId: c.TICKET_PANEL_CHANNEL_ID,
    ticketCategoryId: c.TICKET_CATEGORY_ID,
    logChannelId: c.TICKET_LOG_CHANNEL_ID,
    verifyChannelId: c.VERIFY_CHANNEL_ID,
    verifyRoleId: c.VERIFY_ROLE_ID,
    tamuRoleId: c.TAMU_ROLE_ID,
    welcomeChannelId: c.WELCOME_CHANNEL_ID,
    generalChannelId: c.GENERAL_CHANNEL_ID,
    memberCountChannelId: c.MEMBER_COUNT_CHANNEL_ID,
    memberCountCategoryId: c.MEMBER_COUNT_CATEGORY_ID,
    memberCountCooldownMs: c.MEMBER_COUNT_COOLDOWN_MS,
    keepaliveStatusUrl: c.KEEPALIVE_STATUS_URL,
    keepaliveStatusToken: c.KEEPALIVE_STATUS_TOKEN,
    staffRoleIds: c.TICKET_STAFF_ROLE_IDS,
    staffPingRoleIds: c.TICKET_STAFF_PING_ROLE_IDS,
    commandRoleId: c.COMMAND_ROLE_ID,
    commandCategoryId: c.COMMAND_CATEGORY_ID,
    dataDir: c.DATA_DIR,
    pokowiEnabled: c.POKOWI_ENABLED,
    pokowiChannelId: c.POKOWI_CHANNEL_ID?.trim() || c.GENERAL_CHANNEL_ID,
    pokowiPrefix: c.POKOWI_PREFIX,
    pokowiCooldownMs: c.POKOWI_COOLDOWN_MS,
    pokowiMemoryLimit: c.POKOWI_MEMORY_LIMIT,
    pokowiMessageCharLimit: c.POKOWI_MESSAGE_CHAR_LIMIT,
    pokowiTotalCharLimit: c.POKOWI_TOTAL_CHAR_LIMIT,
    pokowiApiUrl: c.POKOWI_API_URL,
    pokowiApiKey: c.POKOWI_API_KEY,
    pokowiModel:
      c.POKOWI_MODEL?.trim() ||
      (c.POKOWI_PROVIDER === 'opencode' ? 'opencode/deepseek-v4.1-flash-free#high' : 'openai-fast'),
    pokowiMaxTokens: c.POKOWI_MAX_TOKENS,
    pokowiProvider: c.POKOWI_PROVIDER as 'opencode' | 'pollinations',
    pokowiOpenCodeBin: c.POKOWI_OPENCODE_BIN,
    pokowiOpenCodeProxy: c.POKOWI_OPENCODE_PROXY,
    pokowiOpenCodeTimeoutMs: c.POKOWI_OPENCODE_TIMEOUT_MS,
    pokowiOpenCodeAgent: c.POKOWI_OPENCODE_AGENT,
    pokowiOpenCodeFallbackModel: c.POKOWI_OPENCODE_FALLBACK_MODEL,
    pokowiFallbackProvider: c.POKOWI_FALLBACK_PROVIDER as 'pollinations' | 'none',
    pokowiFallbackModel: c.POKOWI_FALLBACK_MODEL,
    keepaliveUnit: c.INSTABOX_KEEPALIVE_UNIT,
    logLevel: c.LOG_LEVEL,
  }));

export type AppConfig = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): AppConfig {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const key = issue.path.map(String).join('.') || 'env';
      return `${key}: ${issue.message}`;
    });

    throw new ConfigError(issues);
  }

  return result.data;
}
