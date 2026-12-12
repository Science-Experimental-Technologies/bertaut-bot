import type { SpotifyLogger } from './spotify.types';

/**
 * Status voice channel ("now playing" di bawah nama channel) itu endpoint yang
 * ketat: Discord membatasi edit channel sekitar 2 kali per 10 menit. Lagu tiga
 * menit berarti permintaan datang jauh lebih cepat daripada izinnya, jadi
 * semua update lewat satu antrean di sini: nilai terbaru menang, yang lama
 * dibuang, dan pengiriman dijeda ke interval aman.
 */

export interface VoiceStatusTrack {
  title: string;
  artist?: string | null;
}

export interface VoiceStatusChannel {
  setStatus(status: string | null): Promise<unknown>;
}

/** Yang dipakai `SpotifyService`; pemilik timer tetap modul ini. */
export interface VoiceStatusSink {
  update(track: VoiceStatusTrack | null): void;
}

export interface VoiceStatusController extends VoiceStatusSink {
  dispose(): void;
}

export interface VoiceStatusSyncOptions {
  logger: SpotifyLogger;
  resolveChannel: () => VoiceStatusChannel | null;
  intervalMs?: number;
  maxLength?: number;
}

export const VOICE_STATUS_INTERVAL_MS = 300_000;
export const VOICE_STATUS_MAX_LENGTH = 500;

const RETRY_CAP_MS = 1_800_000;

export function formatVoiceStatus(track: VoiceStatusTrack): string {
  const title = track.title.trim();
  const artist = (track.artist ?? '').trim();

  return artist ? `🎵 ${title} — ${artist}` : `🎵 ${title}`;
}

export function normalizeVoiceStatus(
  value: string | null,
  maxLength = VOICE_STATUS_MAX_LENGTH,
): string | null {
  if (value === null) {
    return null;
  }

  const collapsed = value.replace(/\s+/g, ' ').trim();

  if (!collapsed) {
    return null;
  }

  if (collapsed.length <= maxLength) {
    return collapsed;
  }

  return `${collapsed.slice(0, Math.max(0, maxLength - 1))}…`;
}

/** Detik vs milidetik: `rawError.retry_after` dari API pakai detik, `retryAfter` discord.js pakai ms. */
export function backoffFromError(error: unknown, fallbackMs: number): number {
  const raw = error as {
    status?: number;
    retryAfter?: number;
    retry_after?: number;
    rawError?: { retry_after?: number };
  };

  const clamp = (ms: number): number => Math.min(Math.max(Math.round(ms), 1_000), RETRY_CAP_MS);

  for (const seconds of [raw?.rawError?.retry_after, raw?.retry_after]) {
    if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) {
      return clamp(seconds * 1_000);
    }
  }

  if (
    typeof raw?.retryAfter === 'number' &&
    Number.isFinite(raw.retryAfter) &&
    raw.retryAfter > 0
  ) {
    return clamp(raw.retryAfter);
  }

  return clamp(fallbackMs);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class VoiceStatusSync implements VoiceStatusController {
  private readonly logger: SpotifyLogger;
  private readonly resolveChannel: () => VoiceStatusChannel | null;
  private readonly intervalMs: number;
  private readonly maxLength: number;

  private timer: NodeJS.Timeout | null = null;
  private pending: string | null | undefined;
  private applied: string | null | undefined;
  private appliedAt = Number.NEGATIVE_INFINITY;
  private retryAt = 0;
  private busy = false;
  private disposed = false;

  constructor(options: VoiceStatusSyncOptions) {
    this.logger = options.logger;
    this.resolveChannel = options.resolveChannel;
    this.intervalMs = options.intervalMs ?? VOICE_STATUS_INTERVAL_MS;
    this.maxLength = options.maxLength ?? VOICE_STATUS_MAX_LENGTH;
  }

  update(track: VoiceStatusTrack | null): void {
    if (this.disposed) {
      return;
    }

    const next = normalizeVoiceStatus(track ? formatVoiceStatus(track) : null, this.maxLength);

    // Belum pernah menulis apa pun: jangan buang jatah rate limit cuma untuk
    // membersihkan status yang memang sudah kosong.
    if (next === null && this.applied === undefined) {
      return;
    }

    if (next === this.pending) {
      return;
    }

    if (next === this.applied && this.pending === undefined) {
      return;
    }

    this.pending = next;
    this.schedule();
  }

  dispose(): void {
    this.disposed = true;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    this.pending = undefined;
  }

  private schedule(): void {
    if (this.disposed || this.busy || this.timer !== null || this.pending === undefined) {
      return;
    }

    const readyAt = Math.max(this.appliedAt + this.intervalMs, this.retryAt);
    const wait = readyAt - Date.now();

    if (wait <= 0) {
      void this.flush();
      return;
    }

    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, wait);
    this.timer.unref?.();
  }

  private async flush(): Promise<void> {
    if (this.disposed || this.busy || this.pending === undefined) {
      return;
    }

    const channel = this.resolveChannel();

    // Belum nyambung ke VC: tidak ada channel untuk ditulisi. Nilai dibuang,
    // bukan ditahan, supaya tidak ada timer yang menagih terus-menerus.
    if (!channel) {
      this.pending = undefined;
      return;
    }

    const value = this.pending;
    this.busy = true;

    try {
      await channel.setStatus(value);
      this.applied = value;
      this.appliedAt = Date.now();
      this.retryAt = 0;

      if (this.pending === value) {
        this.pending = undefined;
      }

      this.logger.info(
        value ? `spotify: status VC diperbarui (${value})` : 'spotify: status VC dibersihkan',
      );
    } catch (error) {
      const status = (error as { status?: number }).status;

      if (status === 429) {
        const wait = backoffFromError(error, this.intervalMs);
        this.retryAt = Date.now() + wait;
        this.logger.warn(
          `spotify: status VC kena rate limit, ulangi dalam ${Math.round(wait / 1_000)}s`,
        );
      } else {
        // Izin kurang atau channel hilang: mengulang tidak akan menyembuhkannya.
        if (this.pending === value) {
          this.pending = undefined;
        }

        this.logger.warn(`spotify: status VC gagal (${errorMessage(error)})`);
      }
    } finally {
      this.busy = false;
      this.schedule();
    }
  }
}
