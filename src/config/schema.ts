import os from 'node:os';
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

    BERTAUT_ENABLED: flag(true),
    BERTAUT_CHANNEL_ID: z.string().optional(),
    BERTAUT_PREFIX: text('Riski'),
    BERTAUT_COOLDOWN_MS: number(10_000, 1_000, 600_000),
    BERTAUT_MEMORY_LIMIT: number(50, 1, 200),
    BERTAUT_MESSAGE_CHAR_LIMIT: number(5_000, 100, 50_000),
    BERTAUT_TOTAL_CHAR_LIMIT: number(40_000, 1_000, 200_000),
    BERTAUT_API_URL: text('https://text.pollinations.ai/openai'),
    BERTAUT_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((value) => value ?? ''),
    BERTAUT_MODEL: z.string().optional(),
    BERTAUT_MAX_TOKENS: number(300, 16, 4_000),
    BERTAUT_PROVIDER: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? '').trim().toLowerCase() === 'opencode' ? 'opencode' : 'pollinations',
      ),
    BERTAUT_OPENCODE_BIN: text('opencode'),
    BERTAUT_OPENCODE_PROXY: z
      .string()
      .optional()
      .transform((value) => (value === undefined ? 'http://127.0.0.1:41987' : value.trim())),
    BERTAUT_OPENCODE_TIMEOUT_MS: number(180_000, 10_000, 600_000),
    BERTAUT_OPENCODE_AGENT: text('bertaut'),
    BERTAUT_OPENCODE_FALLBACK_MODEL: z
      .string()
      .optional()
      .transform((value) => (value ?? '').trim()),
    BERTAUT_FALLBACK_PROVIDER: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? '').trim().toLowerCase() === 'none' ? 'none' : 'pollinations',
      ),
    BERTAUT_FALLBACK_MODEL: text('openai-fast'),

    SPOTIFY_ENABLED: flag(false),
    SPOTIFY_BIN: text('go-librespot'),
    SPOTIFY_FFMPEG_BIN: text('ffmpeg'),
    SPOTIFY_API_HOST: text('127.0.0.1'),
    SPOTIFY_API_PORT: number(3678, 1024, 65_535),
    SPOTIFY_DEVICE_NAME: text('Riski VC'),
    SPOTIFY_YTDLP_BIN: text('yt-dlp'),
    SPOTIFY_CLIENT_ID: text(''),
    SPOTIFY_CLIENT_SECRET: text(''),
    SPOTIFY_BITRATE: number(320, 96, 320),
    SPOTIFY_PIPE_PATH: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : '')),
    SPOTIFY_CONFIG_DIR: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : '')),
    SPOTIFY_VC_STATUS: flag(true),
    SPOTIFY_VC_STATUS_INTERVAL_MS: number(300_000, 60_000, 3_600_000),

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
    bertautEnabled: c.BERTAUT_ENABLED,
    bertautChannelId: c.BERTAUT_CHANNEL_ID?.trim() || c.GENERAL_CHANNEL_ID,
    bertautPrefix: c.BERTAUT_PREFIX,
    bertautCooldownMs: c.BERTAUT_COOLDOWN_MS,
    bertautMemoryLimit: c.BERTAUT_MEMORY_LIMIT,
    bertautMessageCharLimit: c.BERTAUT_MESSAGE_CHAR_LIMIT,
    bertautTotalCharLimit: c.BERTAUT_TOTAL_CHAR_LIMIT,
    bertautApiUrl: c.BERTAUT_API_URL,
    bertautApiKey: c.BERTAUT_API_KEY,
    bertautModel:
      c.BERTAUT_MODEL?.trim() ||
      (c.BERTAUT_PROVIDER === 'opencode'
        ? 'opencode/deepseek-v4.1-flash-free#high'
        : 'openai-fast'),
    bertautMaxTokens: c.BERTAUT_MAX_TOKENS,
    bertautProvider: c.BERTAUT_PROVIDER as 'opencode' | 'pollinations',
    bertautOpenCodeBin: c.BERTAUT_OPENCODE_BIN,
    bertautOpenCodeProxy: c.BERTAUT_OPENCODE_PROXY,
    bertautOpenCodeTimeoutMs: c.BERTAUT_OPENCODE_TIMEOUT_MS,
    bertautOpenCodeAgent: c.BERTAUT_OPENCODE_AGENT,
    bertautOpenCodeFallbackModel: c.BERTAUT_OPENCODE_FALLBACK_MODEL,
    bertautFallbackProvider: c.BERTAUT_FALLBACK_PROVIDER as 'pollinations' | 'none',
    bertautFallbackModel: c.BERTAUT_FALLBACK_MODEL,
    spotifyEnabled: c.SPOTIFY_ENABLED,
    spotifyBin: c.SPOTIFY_BIN,
    spotifyFfmpegBin: c.SPOTIFY_FFMPEG_BIN,
    spotifyApiHost: c.SPOTIFY_API_HOST,
    spotifyApiPort: c.SPOTIFY_API_PORT,
    spotifyDeviceName: c.SPOTIFY_DEVICE_NAME,
    spotifyYtdlpBin: c.SPOTIFY_YTDLP_BIN,
    spotifyClientId: c.SPOTIFY_CLIENT_ID,
    spotifyClientSecret: c.SPOTIFY_CLIENT_SECRET,
    spotifyBitrate: c.SPOTIFY_BITRATE,
    spotifyPipePath: c.SPOTIFY_PIPE_PATH || path.join(c.DATA_DIR, 'spotify.pcm'),
    spotifyConfigDir: c.SPOTIFY_CONFIG_DIR || path.join(os.homedir(), '.config', 'go-librespot'),
    spotifyVcStatus: c.SPOTIFY_VC_STATUS,
    spotifyVcStatusIntervalMs: c.SPOTIFY_VC_STATUS_INTERVAL_MS,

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
