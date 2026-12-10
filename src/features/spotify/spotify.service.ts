import {
  StreamType,
  createAudioPlayer,
  createAudioResource,
  getVoiceConnection,
  type AudioPlayer,
  type PlayerSubscription,
  type VoiceConnection,
} from '@discordjs/voice';
import {
  spawnSpotifyAudio,
  type SpotifyAudioStream,
  type SpotifyAudioOptions,
} from './spotify.audio';
import { SpotifyApi } from './spotify.api';
import type { SpotifyDaemon } from './spotify.daemon';
import { toSpotifyUri } from './spotify.uri';
import { formatTrackLine, type SpotifyLogger, type SpotifyStatus } from './spotify.types';

export interface SpotifyServiceOptions {
  enabled: boolean;
  guildId: string;
  pipePath: string;
  ffmpegBin: string;
  bitrate: number;
  api: SpotifyApi;
  daemon: SpotifyDaemon;
  logger: SpotifyLogger;
  attachIntervalMs?: number;
  getConnection?: (guildId: string) => VoiceConnection | undefined;
  spawnAudio?: (options: SpotifyAudioOptions) => SpotifyAudioStream;
}

export interface PlayResult {
  uri: string;
  label: string;
}

/**
 * Jembatan Spotify -> voice channel: player Discord di-attach ke koneksi
 * stay-vc, sumbernya FFmpeg yang baca PCM dari FIFO go-librespot.
 * Kalau stream mati (pindah lagu, reconnect), loop attach yang menghidupkan lagi.
 */
export class SpotifyService {
  private readonly options: SpotifyServiceOptions;
  private readonly api: SpotifyApi;
  private readonly player: AudioPlayer;
  private readonly intervalMs: number;
  private readonly resolveConnection: (guildId: string) => VoiceConnection | undefined;
  private readonly spawnAudio: (options: SpotifyAudioOptions) => SpotifyAudioStream;

  private timer: NodeJS.Timeout | null = null;
  private connection: VoiceConnection | null = null;
  private subscription: PlayerSubscription | null = null;
  private audio: SpotifyAudioStream | null = null;
  private stopping = false;
  private started = false;

  constructor(options: SpotifyServiceOptions) {
    this.options = options;
    this.api = options.api;
    this.intervalMs = options.attachIntervalMs ?? 5_000;
    this.resolveConnection = options.getConnection ?? getVoiceConnection;
    this.spawnAudio = options.spawnAudio ?? spawnSpotifyAudio;
    this.player = createAudioPlayer();

    this.player.on('error', (error) => {
      this.options.logger.error(`spotify: player error (${error.message})`);
      this.resetAudio();
    });
  }

  get enabled(): boolean {
    return this.options.enabled;
  }

  get connected(): boolean {
    return this.connection !== null;
  }

  start(): void {
    if (!this.options.enabled || this.started) {
      return;
    }

    this.started = true;
    this.stopping = false;

    void this.options.daemon
      .start()
      .then(() => {
        if (this.stopping) {
          return;
        }

        this.tick();
        this.timer = setInterval(() => this.tick(), this.intervalMs);
        this.timer.unref();
      })
      .catch((error: unknown) => {
        this.options.logger.error(
          `spotify: daemon gagal start (${error instanceof Error ? error.message : String(error)})`,
        );
      });

    this.options.logger.info('spotify: bridge aktif');
  }

  stop(): void {
    this.stopping = true;

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    this.unsubscribe();
    this.resetAudio();
    this.player.stop(true);
    this.connection = null;
    this.options.daemon.stop();
    this.started = false;
  }

  status(): Promise<SpotifyStatus | null> {
    return this.api.status();
  }

  async play(input: string): Promise<PlayResult> {
    const uri = toSpotifyUri(input);

    if (uri) {
      await this.api.play(uri);
      const status = await this.api.status().catch(() => null);

      return { uri, label: status?.track ? formatTrackLine(status.track) : uri };
    }

    const tracks = await this.api.searchTracks(input, 1);
    const first = tracks[0];

    if (!first) {
      throw new Error(`Lagu "${input}" nggak ketemu`);
    }

    await this.api.play(first.uri);

    return { uri: first.uri, label: formatTrackLine(first) };
  }

  async pause(): Promise<void> {
    await this.api.pause();
  }

  async resume(): Promise<void> {
    await this.api.resume();
  }

  async stopPlayback(): Promise<void> {
    await this.api.stop();
  }

  async skip(): Promise<void> {
    await this.api.next();
  }

  async previous(): Promise<void> {
    await this.api.previous();
  }

  async deviceAuth(): Promise<{ url: string; code: string } | null> {
    const auth = await this.api.deviceAuth();

    if (!auth) {
      return null;
    }

    return { url: auth.url, code: auth.code };
  }

  private tick(): void {
    if (this.stopping) {
      return;
    }

    const connection = this.resolveConnection(this.options.guildId);

    if (!connection) {
      return;
    }

    if (this.connection !== connection) {
      this.unsubscribe();
      this.connection = connection;
      this.subscription = connection.subscribe(this.player) ?? null;

      if (!this.subscription) {
        this.options.logger.warn('spotify: gagal subscribe player ke voice connection');
      }
    }

    if (!this.audio) {
      this.startStream();
    }
  }

  private startStream(): void {
    try {
      const audio = this.spawnAudio({
        ffmpegBin: this.options.ffmpegBin,
        pipePath: this.options.pipePath,
        bitrate: this.options.bitrate,
        logger: this.options.logger,
      });

      audio.stream.once('close', () => {
        if (this.audio === audio) {
          this.audio = null;
        }
      });

      this.audio = audio;
      this.player.play(createAudioResource(audio.stream, { inputType: StreamType.OggOpus }));
    } catch (error) {
      this.audio = null;
      this.options.logger.error(
        `spotify: gagal mulai stream (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }

  private resetAudio(): void {
    const audio = this.audio;
    this.audio = null;
    this.player.stop(true);
    audio?.kill();
  }

  private unsubscribe(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
  }
}
