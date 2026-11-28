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
  readonly dataDir: string;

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
    this.dataDir = path.resolve(process.cwd(), env.DATA_DIR?.trim() || 'data');
  }

  private parseIdList(value: string | undefined, fallback: readonly string[]): string[] {
    const raw = (value ?? '').trim();
    const source = raw.length > 0 ? raw.split(',') : [...fallback];
    return source.map((id) => id.trim()).filter((id) => id.length > 0);
  }
}
