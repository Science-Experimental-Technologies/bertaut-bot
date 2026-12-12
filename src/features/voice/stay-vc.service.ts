import { StayVcStore } from './stay-vc.store';
import type {
  StayVcConnector,
  StayVcConnection,
  StayVcLogger,
  StayVcPhase,
  StayVcSnapshot,
} from './stay-vc.types';

interface StayVcServiceOptions {
  guildId: string;
  store: StayVcStore;
  connector: StayVcConnector;
  logger: StayVcLogger;
  watchdogMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  now?: () => number;
}

export class StayVcService {
  private phase: StayVcPhase = 'idle';
  private channelId: string | null = null;
  private joinedAt: number | null = null;
  private connection: StayVcConnection | null = null;
  private unsubscribe: (() => void) | null = null;
  private attempts = 0;
  private lastError: string | null = null;
  private retryDelay = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: StayVcServiceOptions) {}

  async join(channelId: string): Promise<StayVcSnapshot> {
    if (this.channelId === channelId && this.connection && this.phase === 'connected') {
      return this.snapshot();
    }

    this.channelId = channelId;
    this.joinedAt = this.now();
    this.attempts = 0;
    this.lastError = null;
    this.options.store.write({
      guildId: this.options.guildId,
      channelId,
      joinedAt: this.joinedAt,
    });

    await this.connect();
    this.startWatchdog();
    return this.snapshot();
  }

  async restore(): Promise<StayVcSnapshot | null> {
    const state = this.options.store.read();

    if (!state) {
      return null;
    }

    this.options.logger.info(`stay-vc: memulihkan koneksi ke channel ${state.channelId}`);
    this.channelId = state.channelId;
    this.joinedAt = state.joinedAt;
    this.attempts = 0;
    this.lastError = null;

    try {
      await this.connect();
    } catch (error) {
      this.options.logger.error(error);
    }

    this.startWatchdog();
    return this.snapshot();
  }

  leave(): void {
    this.clearTimers();
    this.destroyConnection();
    this.options.logger.info('stay-vc: dihentikan');
    this.channelId = null;
    this.joinedAt = null;
    this.attempts = 0;
    this.lastError = null;
    this.phase = 'idle';
    this.options.store.clear();
  }

  async tick(): Promise<void> {
    if (!this.channelId || this.phase === 'connected') {
      return;
    }

    this.clearRetryTimer();

    try {
      await this.connect();
    } catch (error) {
      this.options.logger.warn(`Gagal reconnect stay-vc: ${String(error)}`);
    }
  }

  snapshot(): StayVcSnapshot {
    return {
      phase: this.phase,
      channelId: this.channelId,
      joinedAt: this.joinedAt,
      attempts: this.attempts,
      lastError: this.lastError,
      retryDelayMs: this.retryDelay,
    };
  }

  elapsedMs(): number {
    return this.joinedAt === null ? 0 : Math.max(0, this.now() - this.joinedAt);
  }

  private async connect(): Promise<void> {
    if (!this.channelId) {
      return;
    }

    this.phase = 'connecting';

    try {
      // Inside the try: a connector that throws while tearing down the old
      // connection must land in the same backoff path as a failed join.
      this.destroyConnection();
      const connection = await this.options.connector.connect(this.options.guildId, this.channelId);
      this.connection = connection;
      this.unsubscribe = connection.onStateChange((status) => this.handleStatus(status));
      this.handleStatus(connection.status);
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.phase = 'reconnecting';
      this.scheduleReconnect();
      throw error;
    }
  }

  private handleStatus(status: string): void {
    if (status === 'ready') {
      this.phase = 'connected';
      this.attempts = 0;
      this.retryDelay = 0;
      this.lastError = null;
      this.clearRetryTimer();
      this.options.logger.info(`stay-vc: tersambung ke channel ${this.channelId ?? '?'}`);
      return;
    }

    if (status === 'destroyed') {
      // Terminal: @discordjs/voice has already torn the socket down, so the
      // handle must be dropped without a second destroy().
      this.releaseHandle();

      if (this.channelId) {
        this.phase = 'reconnecting';
        this.scheduleReconnect();
      }

      return;
    }

    if (status === 'disconnected') {
      if (this.channelId) {
        this.phase = 'reconnecting';
        this.scheduleReconnect();
      }
      return;
    }

    this.phase = 'connecting';
  }

  private scheduleReconnect(): void {
    if (this.retryTimer || !this.channelId) {
      return;
    }

    const delay = this.retryDelayMs();
    this.retryDelay = delay;
    this.attempts += 1;
    this.options.logger.warn(
      `stay-vc: koneksi terputus, mencoba lagi dalam ${delay} ms (percobaan ${this.attempts})`,
    );
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.tick();
    }, delay);
    this.retryTimer.unref?.();
  }

  private startWatchdog(): void {
    if (this.watchdog) {
      return;
    }

    this.watchdog = setInterval(() => {
      void this.tick();
    }, this.options.watchdogMs ?? 30_000);
    this.watchdog.unref?.();
  }

  private retryDelayMs(): number {
    const base = this.options.retryBaseMs ?? 5_000;
    const max = this.options.retryMaxMs ?? 300_000;
    return Math.min(base * 2 ** this.attempts, max);
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearRetryTimer();

    if (this.watchdog) {
      clearInterval(this.watchdog);
      this.watchdog = null;
    }
  }

  private releaseHandle(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.connection = null;
  }

  private destroyConnection(): void {
    const connection = this.connection;

    this.releaseHandle();

    if (!connection) {
      return;
    }

    try {
      connection.destroy();
    } catch (error) {
      // The handle is already gone, so the retry starts from a clean slot even
      // when the socket died underneath us.
      this.options.logger.warn(`stay-vc: gagal menutup koneksi lama: ${String(error)}`);
    }
  }

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }
}
