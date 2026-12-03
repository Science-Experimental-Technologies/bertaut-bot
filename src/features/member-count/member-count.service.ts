import {
  ChannelType,
  PermissionFlagsBits,
  type Guild,
  type GuildBasedChannel,
  type VoiceChannel,
} from 'discord.js';

export interface MemberCountServiceConfig {
  channelId: string;
  categoryId: string;
  cooldownMs: number;
}

export interface MemberCountLogger {
  warn(message: string): void;
}

export interface MemberCountServiceDeps {
  config: MemberCountServiceConfig;
  logger: MemberCountLogger;
  now?: () => number;
  setTimer?: (callback: () => void, ms: number) => NodeJS.Timeout;
  clearTimer?: (timer: NodeJS.Timeout) => void;
}

const NAME_PREFIX = 'Members:';

function isVoiceChannel(channel: GuildBasedChannel | null | undefined): channel is VoiceChannel {
  return channel?.type === ChannelType.GuildVoice;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class MemberCountService {
  private channelId: string;
  private channel: VoiceChannel | null = null;
  private lastRenameAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private syncing = false;
  private pending = false;

  constructor(private readonly deps: MemberCountServiceDeps) {
    this.channelId = deps.config.channelId;
  }

  async ensure(guild: Guild): Promise<void> {
    try {
      await this.sync(guild);
    } catch (error) {
      this.deps.logger.warn(`Channel jumlah member gagal disiapkan: ${errorMessage(error)}`);
    }
  }

  requestSync(guild: Guild): void {
    void this.sync(guild).catch((error) => {
      this.deps.logger.warn(`Channel jumlah member gagal diperbarui: ${errorMessage(error)}`);
    });
  }

  async sync(guild: Guild): Promise<void> {
    if (this.syncing) {
      this.pending = true;
      return;
    }

    this.syncing = true;

    try {
      const channel =
        this.channel ?? (await this.findChannel(guild)) ?? (await this.createChannel(guild));
      this.channel = channel;

      const desired = this.nameFor(guild);
      if (channel.name === desired) {
        return;
      }

      const now = this.now();
      const waitMs = this.deps.config.cooldownMs - (now - this.lastRenameAt);

      if (waitMs > 0) {
        this.schedule(guild, waitMs);
        return;
      }

      try {
        await channel.setName(desired, 'Update jumlah member');
        this.lastRenameAt = this.now();
      } catch (error) {
        this.lastRenameAt = this.now();
        this.channel = null;
        this.channelId = '';
        throw error;
      }
    } finally {
      this.syncing = false;

      if (this.pending) {
        this.pending = false;
        this.requestSync(guild);
      }
    }
  }

  dispose(): void {
    if (this.timer) {
      (this.deps.clearTimer ?? clearTimeout)(this.timer);
      this.timer = null;
    }
  }

  private async findChannel(guild: Guild): Promise<VoiceChannel | null> {
    if (this.channelId) {
      const cached = guild.channels.cache.get(this.channelId);
      const byId = cached ?? (await guild.channels.fetch(this.channelId).catch(() => null));

      if (isVoiceChannel(byId)) {
        return byId;
      }

      if (byId) {
        this.deps.logger.warn(
          `Channel ${this.channelId} bukan voice channel; channel jumlah member dilewati`,
        );
        return null;
      }
    }

    await guild.channels.fetch().catch(() => null);
    const found = guild.channels.cache.find(
      (channel) => isVoiceChannel(channel) && channel.name.startsWith(NAME_PREFIX),
    );

    if (isVoiceChannel(found)) {
      this.channelId = found.id;
      return found;
    }

    return null;
  }

  private async createChannel(guild: Guild): Promise<VoiceChannel> {
    const channel = await guild.channels.create({
      name: this.nameFor(guild),
      type: ChannelType.GuildVoice,
      parent: this.deps.config.categoryId || undefined,
      permissionOverwrites: [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.Connect],
        },
      ],
      reason: 'Channel penghitung member',
    });

    this.channelId = channel.id;
    return channel;
  }

  private nameFor(guild: Guild): string {
    return `${NAME_PREFIX} ${guild.memberCount.toLocaleString('id-ID')}`;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private schedule(guild: Guild, delayMs: number): void {
    if (this.timer) {
      return;
    }

    const timer = (this.deps.setTimer ?? setTimeout)(
      () => {
        this.timer = null;
        this.requestSync(guild);
      },
      Math.max(delayMs, 1_000),
    );

    timer.unref?.();
    this.timer = timer;
  }
}
