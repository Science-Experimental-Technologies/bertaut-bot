import {
  AudioPlayerStatus,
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
import type { YtDlpSource, YtDlpStream } from './spotify.ytdlp';
import { toSpotifyUri } from './spotify.uri';
import { formatTrackLine, type SpotifyLogger } from './spotify.types';

export type SpotifySourceMode = 'librespot' | 'ytdlp';

export interface SpotifyServiceOptions {
  enabled: boolean;
  guildId: string;
  pipePath: string;
  ffmpegBin: string;
  bitrate: number;
  api: SpotifyApi;
  daemon: SpotifyDaemon;
  ytdlp: YtDlpSource;
  logger: SpotifyLogger;
  attachIntervalMs?: number;
  getConnection?: (guildId: string) => VoiceConnection | undefined;
  spawnAudio?: (options: SpotifyAudioOptions) => SpotifyAudioStream;
  setLive?: (live: boolean) => void;
}

export interface PlayResult {
  label: string;
  mode: SpotifySourceMode;
  url: string | null;
}

export interface PlaybackView {
  mode: SpotifySourceMode;
  playing: boolean;
  paused: boolean;
  label: string | null;
  positionMs: number;
  durationMs: number;
}

interface CurrentTrack {
  label: string;
  url: string;
  startedAt: number;
  paused: boolean;
}

/**
 * Jembatan audio -> voice channel dengan dua sumber:
 * - `librespot`: FFmpeg baca PCM dari FIFO go-librespot (butuh Spotify Premium).
 * - `ytdlp`: yt-dlp ambil audio YouTube, FFmpeg transcode (tanpa akun sama sekali).
 * Mode dipilih saat start dari `playback_ready`; kalau pairing datang belakangan,
 * `play()` menaikkan mode ke librespot sendiri.
 */
export class SpotifyService {
  private readonly options: SpotifyServiceOptions;
  private readonly api: SpotifyApi;
  private readonly ytdlp: YtDlpSource;
  private readonly player: AudioPlayer;
  private readonly intervalMs: number;
  private readonly resolveConnection: (guildId: string) => VoiceConnection | undefined;
  private readonly spawnAudio: (options: SpotifyAudioOptions) => SpotifyAudioStream;

  private timer: NodeJS.Timeout | null = null;
  private connection: VoiceConnection | null = null;
  private subscription: PlayerSubscription | null = null;
  private audio: SpotifyAudioStream | null = null;
  private stream: YtDlpStream | null = null;
  private current: CurrentTrack | null = null;
  private mode: SpotifySourceMode = 'ytdlp';
  private stopping = false;
  private started = false;
  private live = false;

  constructor(options: SpotifyServiceOptions) {
    this.options = options;
    this.api = options.api;
    this.ytdlp = options.ytdlp;
    this.intervalMs = options.attachIntervalMs ?? 5_000;
    this.resolveConnection = options.getConnection ?? getVoiceConnection;
    this.spawnAudio = options.spawnAudio ?? spawnSpotifyAudio;
    this.player = createAudioPlayer();

    this.player.on('error', (error) => {
      this.options.logger.error(`spotify: player error (${error.message})`);
      this.resetStream();
    });

    this.player.on(AudioPlayerStatus.Idle, () => {
      this.applyLive(false);
    });
  }

  get enabled(): boolean {
    return this.options.enabled;
  }

  get connected(): boolean {
    return this.connection !== null;
  }

  get source(): SpotifySourceMode {
    return this.mode;
  }

  start(): void {
    if (!this.options.enabled || this.started) {
      return;
    }

    this.started = true;
    this.stopping = false;

    void this.options.daemon
      .start()
      .then(async () => {
        if (this.stopping) {
          return;
        }

        this.mode = await this.detectMode();
        this.options.logger.info(`spotify: bridge aktif (sumber ${this.mode})`);

        this.tick();
        this.timer = setInterval(() => this.tick(), this.intervalMs);
        this.timer.unref();
      })
      .catch((error: unknown) => {
        this.options.logger.error(
          `spotify: daemon gagal start (${error instanceof Error ? error.message : String(error)})`,
        );
      });

    this.options.logger.info('spotify: bridge disiapkan');
  }

  stop(): void {
    this.stopping = true;

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    this.unsubscribe();
    this.resetStream();
    this.player.stop(true);
    this.connection = null;
    this.options.daemon.stop();
    this.started = false;
    this.applyLive(false);
  }

  async view(): Promise<PlaybackView> {
    if (this.mode === 'librespot') {
      const status = await this.api.status().catch(() => null);

      if (status?.track) {
        return {
          mode: 'librespot',
          playing: !status.paused && !status.stopped,
          paused: status.paused,
          label: formatTrackLine(status.track),
          positionMs: status.track.position,
          durationMs: status.track.duration,
        };
      }

      return {
        mode: 'librespot',
        playing: false,
        paused: false,
        label: null,
        positionMs: 0,
        durationMs: 0,
      };
    }

    const current = this.current;

    return {
      mode: 'ytdlp',
      playing: this.player.state.status === 'playing',
      paused: current?.paused ?? false,
      label: current?.label ?? null,
      positionMs: current ? Math.max(0, Date.now() - current.startedAt) : 0,
      durationMs: 0,
    };
  }

  async play(input: string): Promise<PlayResult> {
    if (this.mode === 'ytdlp' && (await this.tryUpgradeToLibrespot())) {
      this.options.logger.info('spotify: pairing terdeteksi, pindah ke librespot');
    }

    if (this.mode === 'librespot') {
      try {
        const result = await this.playFromLibrespot(input);
        this.applyLive(true);

        return result;
      } catch (error) {
        this.options.logger.warn(
          `spotify: librespot gagal (${error instanceof Error ? error.message : String(error)}), fallback yt-dlp`,
        );
        this.mode = 'ytdlp';
      }
    }

    const result = await this.playFromYouTube(input);
    this.applyLive(true);

    return result;
  }

  async pause(): Promise<void> {
    if (this.mode === 'librespot') {
      await this.api.pause();
      this.applyLive(false);
      return;
    }

    if (this.player.state.status === 'playing') {
      this.player.pause();
    }

    if (this.current) {
      this.current.paused = true;
    }

    this.applyLive(false);
  }

  async resume(): Promise<void> {
    if (this.mode === 'librespot') {
      await this.api.resume();
      this.applyLive(true);
      return;
    }

    if (this.player.state.status === 'paused' || this.player.state.status === 'autopaused') {
      this.player.unpause();
    }

    if (this.current) {
      this.current.paused = false;
    }

    this.applyLive(true);
  }

  async stopPlayback(): Promise<void> {
    if (this.mode === 'librespot') {
      await this.api.stop();
      this.applyLive(false);
      return;
    }

    this.resetStream();
    this.current = null;
    this.player.stop(true);
    this.applyLive(false);
  }

  async skip(): Promise<void> {
    if (this.mode === 'ytdlp') {
      throw new Error('Skip cuma jalan di mode librespot; mode YouTube belum punya queue.');
    }

    await this.api.next();
  }

  async previous(): Promise<void> {
    if (this.mode === 'ytdlp') {
      throw new Error('Previous cuma jalan di mode librespot; mode YouTube belum punya queue.');
    }

    await this.api.previous();
  }

  async deviceAuth(): Promise<{ url: string; code: string } | null> {
    const auth = await this.api.deviceAuth();

    if (!auth) {
      return null;
    }

    return { url: auth.url, code: auth.code };
  }

  private async detectMode(): Promise<SpotifySourceMode> {
    try {
      const root = await this.api.root();

      return root?.playback_ready ? 'librespot' : 'ytdlp';
    } catch {
      return 'ytdlp';
    }
  }

  private async tryUpgradeToLibrespot(): Promise<boolean> {
    const mode = await this.detectMode();

    if (mode !== 'librespot') {
      return false;
    }

    this.mode = 'librespot';

    return true;
  }

  private async playFromLibrespot(input: string): Promise<PlayResult> {
    const uri = toSpotifyUri(input);

    if (uri) {
      await this.api.play(uri);
      const status = await this.api.status().catch(() => null);

      return {
        label: status?.track ? formatTrackLine(status.track) : uri,
        mode: 'librespot',
        url: uri,
      };
    }

    const tracks = await this.api.searchTracks(input, 1);
    const first = tracks[0];

    if (!first) {
      throw new Error(`Lagu "${input}" nggak ketemu di Spotify`);
    }

    await this.api.play(first.uri);

    return { label: formatTrackLine(first), mode: 'librespot', url: first.uri };
  }

  private async playFromYouTube(input: string): Promise<PlayResult> {
    const connection = this.ensureConnection();

    if (!connection) {
      throw new Error('Riski belum nyambung ke voice channel.');
    }

    const match = await this.ytdlp.resolve(input);

    if (!match) {
      throw new Error(`Lagu "${input}" nggak ketemu di YouTube`);
    }

    this.resetStream();

    const stream = this.ytdlp.open(match.url);
    this.stream = stream;
    this.current = { label: match.title, url: match.url, startedAt: Date.now(), paused: false };

    stream.stream.once('close', () => {
      if (this.stream === stream) {
        this.stream = null;
      }
    });

    this.player.play(
      createAudioResource(stream.stream, { inputType: StreamType.OggOpus, inlineVolume: false }),
    );

    return {
      label: match.title,
      mode: 'ytdlp',
      url: match.url,
    };
  }

  private tick(): void {
    if (this.stopping) {
      return;
    }

    const connection = this.ensureConnection();

    if (!connection) {
      return;
    }

    if (this.mode === 'librespot' && !this.audio) {
      this.startStream();
    }

    if (this.mode === 'librespot') {
      void this.syncLibrespotLive();
    }
  }

  private applyLive(live: boolean): void {
    if (this.live === live) {
      return;
    }

    this.live = live;
    this.options.setLive?.(live);
  }

  private async syncLibrespotLive(): Promise<void> {
    const status = await this.api.status().catch(() => null);
    const playing = Boolean(status?.track) && !status?.paused && !status?.stopped;
    this.applyLive(playing);
  }

  private ensureConnection(): VoiceConnection | null {
    const connection = this.resolveConnection(this.options.guildId);

    if (!connection) {
      return null;
    }

    if (this.connection !== connection) {
      this.unsubscribe();
      this.connection = connection;
      this.subscription = connection.subscribe(this.player) ?? null;

      // Voice state balik ke default (mute) tiap koneksi baru; paksa sync ulang.
      this.live = false;

      if (this.player.state.status === AudioPlayerStatus.Playing) {
        this.applyLive(true);
      }

      if (!this.subscription) {
        this.options.logger.warn('spotify: gagal subscribe player ke voice connection');
      }
    }

    return connection;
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

  private resetStream(): void {
    const stream = this.stream;
    const audio = this.audio;
    this.stream = null;
    this.audio = null;
    stream?.kill();
    audio?.kill();
  }

  private unsubscribe(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
  }
}
