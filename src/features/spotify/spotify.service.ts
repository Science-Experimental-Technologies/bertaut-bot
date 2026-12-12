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
import type { YtDlpMatch, YtDlpSource, YtDlpStream } from './spotify.ytdlp';
import type { SpotifyCatalog } from './spotify.catalog';
import { LikeStore } from './spotify.likes';
import { toSpotifyUri } from './spotify.uri';
import { lookupArtwork, metadataMatches, youtubeThumbnail, type ArtworkInfo } from './spotify.art';
import { formatTrackLine, type SpotifyLogger } from './spotify.types';
import type { VoiceStatusSink } from './spotify.voice-status';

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
  likes: LikeStore;
  catalog?: SpotifyCatalog;
  logger: SpotifyLogger;
  attachIntervalMs?: number;
  getConnection?: (guildId: string) => VoiceConnection | undefined;
  spawnAudio?: (options: SpotifyAudioOptions) => SpotifyAudioStream;
  setLive?: (live: boolean) => void;
  voiceStatus?: VoiceStatusSink;
}

export interface PlayResult {
  label: string;
  mode: SpotifySourceMode;
  url: string | null;
  queued?: boolean;
  queuePosition?: number;
}

export interface PlaybackView {
  mode: SpotifySourceMode;
  playing: boolean;
  paused: boolean;
  label: string | null;
  artist: string | null;
  requester: string | null;
  url: string | null;
  cover: string | null;
  positionMs: number;
  durationMs: number;
  repeat: boolean;
  shuffle: boolean;
  liked: boolean;
  canNext: boolean;
  canPrevious: boolean;
  queueLength: number;
  ended: boolean;
}

interface CurrentTrack {
  label: string;
  artist: string | null;
  url: string;
  startedAt: number;
  paused: boolean;
  pausedAt: number | null;
  cover: string | null;
  durationMs: number;
}

function spotifyWebUrl(uri: string): string | null {
  const parts = uri.split(':');

  if (parts.length !== 3 || parts[0] !== 'spotify') {
    return null;
  }

  return `https://open.spotify.com/${parts[1]}/${parts[2]}`;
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
  private readonly catalog: SpotifyCatalog | undefined;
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
  private history: CurrentTrack[] = [];
  private readonly artworkCache = new Map<string, ArtworkInfo>();
  private queue: YtDlpMatch[] = [];
  private pool: YtDlpMatch[] = [];
  private repeat = false;
  private shuffle = false;
  private requester: string | null = null;
  private lastStartAt = 0;
  private finished = false;
  private librespotQueued = 0;

  constructor(options: SpotifyServiceOptions) {
    this.options = options;
    this.api = options.api;
    this.ytdlp = options.ytdlp;
    this.catalog = options.catalog;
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
      void this.handleIdle();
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
    this.current = null;
    this.requester = null;
    this.queue = [];
    this.pool = [];
    this.history = [];
    this.finished = false;
    this.librespotQueued = 0;
    this.options.daemon.stop();
    this.started = false;
    this.applyLive(false);
  }

  async view(): Promise<PlaybackView> {
    if (this.mode === 'librespot') {
      const status = await this.api.status().catch(() => null);
      const track = status?.track ?? null;
      const url = track ? spotifyWebUrl(track.uri) : null;
      const hasNext =
        Boolean(status?.next_track) || this.librespotQueued > 0 || Boolean(status?.context_uri);

      return {
        mode: 'librespot',
        playing: Boolean(track) && !status?.paused && !status?.stopped,
        paused: status?.paused ?? false,
        label: track ? formatTrackLine(track) : null,
        artist: track ? track.artist_names.join(', ') : null,
        requester: this.requester,
        url,
        cover: track?.album_cover_url ?? null,
        positionMs: track?.position ?? 0,
        durationMs: track?.duration ?? 0,
        repeat: this.repeat,
        shuffle: this.shuffle,
        liked: url ? this.options.likes.has(url) : false,
        canNext: Boolean(track) && hasNext,
        canPrevious: (track?.position ?? 0) > 3_000,
        queueLength: this.librespotQueued,
        ended: false,
      };
    }

    const current = this.current;
    const paused =
      this.player.state.status === 'paused' || this.player.state.status === 'autopaused';
    const elapsed = this.elapsedMs();

    return {
      mode: 'ytdlp',
      playing: this.player.state.status === 'playing',
      paused,
      label: current?.label ?? null,
      artist: null,
      requester: this.requester,
      url: current?.url ?? null,
      cover: current?.cover ?? (current ? youtubeThumbnail(current.url) : null),
      positionMs: elapsed,
      durationMs: current?.durationMs ?? 0,
      repeat: this.repeat,
      shuffle: this.shuffle,
      liked: current ? this.options.likes.has(current.url) : false,
      canNext:
        Boolean(current) && (this.queue.length > 0 || (this.shuffle && this.pool.length > 0)),
      canPrevious: this.history.length > 0 || Boolean(current),
      queueLength: this.queue.length,
      ended: this.finished,
    };
  }

  /** Waktu berjalan tanpa ikut menghitung jeda pause. */
  private elapsedMs(): number {
    const current = this.current;

    if (!current) {
      return 0;
    }

    const until = current.pausedAt ?? Date.now();
    const elapsed = Math.max(0, until - current.startedAt);

    return current.durationMs > 0 ? Math.min(elapsed, current.durationMs) : elapsed;
  }

  async play(input: string, requester?: string | null): Promise<PlayResult> {
    if (this.mode === 'ytdlp' && (await this.tryUpgradeToLibrespot())) {
      this.options.logger.info('spotify: pairing terdeteksi, pindah ke librespot');
    }

    if (this.mode === 'librespot') {
      try {
        const result = await this.playFromLibrespot(input);
        this.requester = requester ?? null;
        this.applyLive(true);

        return result;
      } catch (error) {
        this.options.logger.warn(
          `spotify: librespot gagal (${error instanceof Error ? error.message : String(error)}), fallback yt-dlp`,
        );
        this.mode = 'ytdlp';
      }
    }

    if (this.mode === 'ytdlp' && this.current) {
      if (!this.ensureConnection()) {
        throw new Error('Riski belum nyambung ke voice channel.');
      }

      const match = await this.resolveFirst(input);

      if (!match) {
        throw new Error(`Lagu "${input}" nggak ketemu di YouTube`);
      }

      this.enqueueMatch(match);
      this.requester = requester ?? this.requester;

      return {
        label: match.title,
        mode: 'ytdlp',
        url: match.url,
        queued: true,
        queuePosition: this.queue.length,
      };
    }

    const result = await this.playFromYouTube(input);
    this.requester = requester ?? null;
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
      this.current.pausedAt = Date.now();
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

      if (this.current.pausedAt) {
        this.current.startedAt += Date.now() - this.current.pausedAt;
        this.current.pausedAt = null;
      }
    }

    this.finished = false;
    this.applyLive(true);
  }

  async stopPlayback(): Promise<void> {
    if (this.mode === 'librespot') {
      await this.api.stop();
      this.applyLive(false);
      this.publishVoiceStatus(null);

      return;
    }

    this.resetStream();
    this.current = null;
    this.requester = null;
    this.queue = [];
    this.pool = [];
    this.history = [];
    this.finished = false;
    this.librespotQueued = 0;
    this.player.stop(true);
    this.applyLive(false);
    this.publishVoiceStatus(null);
  }

  async next(): Promise<void> {
    if (this.mode === 'librespot') {
      await this.api.next();
      return;
    }

    const match = this.queue.shift() ?? this.pickFromPool();

    if (!match) {
      throw new Error('Antrean habis. Pakai /play-song play buat lagu baru.');
    }

    await this.startYouTubeMatch(match, true);
    this.applyLive(true);
  }

  async skip(): Promise<void> {
    await this.next();
  }

  async previous(): Promise<void> {
    if (this.mode === 'librespot') {
      await this.api.previous();
      return;
    }

    const previous = this.history.pop();

    if (!previous) {
      await this.replay();
      return;
    }

    await this.startYouTubeMatch(
      {
        url: previous.url,
        title: previous.label,
        durationMs: previous.durationMs,
        channel: '',
        artist: previous.artist,
      },
      false,
    );
    this.applyLive(true);
  }

  async replay(): Promise<void> {
    if (this.mode === 'librespot') {
      await this.api.seek(0);
      await this.api.resume();
      this.applyLive(true);
      return;
    }

    if (!this.current) {
      throw new Error('Belum ada lagu buat diulang.');
    }

    await this.startYouTubeMatch(
      {
        url: this.current.url,
        title: this.current.label,
        durationMs: this.current.durationMs,
        channel: '',
        artist: this.current.artist,
      },
      false,
    );
    this.applyLive(true);
  }

  async toggleRepeat(): Promise<boolean> {
    this.repeat = !this.repeat;

    return this.repeat;
  }

  async toggleShuffle(): Promise<boolean> {
    this.shuffle = !this.shuffle;

    return this.shuffle;
  }

  async toggleLike(): Promise<boolean> {
    const current = await this.view();
    const key = current.url
      ? current.url.startsWith('spotify:')
        ? (spotifyWebUrl(current.url) ?? current.url)
        : current.url
      : current.label;

    if (!key) {
      throw new Error('Belum ada lagu buat di-like.');
    }

    return this.options.likes.toggle(key);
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
    const status = await this.api.status().catch(() => null);
    const active = Boolean(status?.track) && !status?.paused && !status?.stopped;

    if (active) {
      const tracks = uri ? [] : await this.api.searchTracks(input, 1);
      const first = tracks[0] ?? null;
      const target = uri ?? first?.uri ?? null;

      if (!target) {
        throw new Error(`Lagu "${input}" nggak ketemu di Spotify`);
      }

      await this.api.addToQueue(target);
      this.librespotQueued += 1;

      return {
        label: first ? formatTrackLine(first) : target,
        mode: 'librespot',
        url: target,
        queued: true,
      };
    }

    if (uri) {
      this.librespotQueued = 0;
      await this.api.play(uri);
      const latest = await this.api.status().catch(() => null);

      return {
        label: latest?.track ? formatTrackLine(latest.track) : uri,
        mode: 'librespot',
        url: uri,
      };
    }

    const tracks = await this.api.searchTracks(input, 1);
    const first = tracks[0];

    if (!first) {
      throw new Error(`Lagu "${input}" nggak ketemu di Spotify`);
    }

    this.librespotQueued = 0;
    await this.api.play(first.uri);

    return { label: formatTrackLine(first), mode: 'librespot', url: first.uri };
  }

  private async playFromYouTube(input: string): Promise<PlayResult> {
    if (!this.ensureConnection()) {
      throw new Error('Riski belum nyambung ke voice channel.');
    }

    const selection = await this.resolveSelection(input, this.shuffle ? 6 : 1);
    const first = selection.best;

    if (!first) {
      throw new Error(`Lagu "${input}" nggak ketemu di YouTube`);
    }

    this.queue = this.shuffle
      ? selection.list.filter((match) => match.url !== first.url).slice(0, 20)
      : [];
    this.pool = [first, ...this.queue];
    this.finished = false;
    await this.startYouTubeMatch(first, true);

    return {
      label: first.title,
      mode: 'ytdlp',
      url: first.url,
    };
  }

  /**
   * Katalog Spotify jadi sumber judul/artis/durasi, audio tetap dari YouTube
   * dengan filter kategori Musik. Tanpa kredensial katalog, jalur lama dipakai.
   */
  private async resolveFirst(input: string): Promise<YtDlpMatch | null> {
    return (await this.resolveSelection(input, 1)).best;
  }

  private async resolveSelection(
    input: string,
    count: number,
  ): Promise<{ best: YtDlpMatch | null; list: YtDlpMatch[] }> {
    const catalog = this.catalog;
    const plainQuery = !toSpotifyUri(input) && !/^https?:\/\//i.test(input);

    if (catalog?.enabled && plainQuery) {
      const track = await catalog.search(input);

      if (track) {
        const query = `${track.artists} ${track.title}`.trim();
        const ranked = await this.ytdlp.resolveMusicList(
          query,
          { title: track.title, artists: track.artists, durationMs: track.durationMs },
          Math.max(count, 3),
        );

        if (ranked.best) {
          const list = ranked.list.map((match) => ({
            ...match,
            cover: match.cover ?? track.cover,
            durationMs: track.durationMs > 0 ? track.durationMs : match.durationMs,
          }));

          return { best: list[0] ?? null, list };
        }

        this.options.logger.warn(`spotify: audio YouTube buat "${track.title}" nggak ketemu`);
      }
    }

    const matches = await this.ytdlp.resolveMany(input, count);

    return { best: matches[0] ?? null, list: matches };
  }

  private async startYouTubeMatch(match: YtDlpMatch, remember: boolean): Promise<void> {
    if (remember && this.current) {
      this.history.push(this.current);

      if (this.history.length > 20) {
        this.history.shift();
      }
    }

    this.resetStream();

    const stream = this.ytdlp.open(match.url);
    this.stream = stream;
    this.current = {
      label: match.title,
      artist: match.artist ?? null,
      url: match.url,
      startedAt: Date.now(),
      paused: false,
      pausedAt: null,
      cover: match.cover ?? null,
      durationMs: match.durationMs,
    };
    this.lastStartAt = Date.now();
    this.finished = false;

    stream.stream.once('close', () => {
      if (this.stream === stream) {
        this.stream = null;
      }
    });

    this.player.play(createAudioResource(stream.stream, { inputType: StreamType.OggOpus }));

    void this.fillArtwork(match);
  }

  /**
   * Artwork iTunes cuma kosmetik: jangan tahan tombol next/interaksi menunggunya.
   * Sekalian jadi sumber judul+artis buat status VC — label YouTube bentuknya
   * "Artis - Judul (Official Video)", bukan judul dulu.
   */
  private async fillArtwork(match: YtDlpMatch): Promise<void> {
    let art: ArtworkInfo | null = null;

    try {
      art = await lookupArtwork(match.title, this.options.logger, this.artworkCache);
    } catch {
      // artwork gagal bukan alasan lagu ikut gagal
    }

    if (this.current?.url !== match.url) {
      return;
    }

    const meta = art && metadataMatches(match.title, art) ? art : null;

    this.current.cover = this.current.cover ?? art?.cover ?? null;
    this.current.durationMs = match.durationMs || art?.durationMs || 0;
    this.current.artist = this.current.artist ?? meta?.artist ?? null;

    this.publishVoiceStatus({
      title: meta?.title ?? this.current.label,
      artist: this.current.artist,
    });
  }

  private enqueueMatch(match: YtDlpMatch): void {
    this.pool = [match, ...this.pool.filter((item) => item.url !== match.url)].slice(0, 60);
    this.queue = [...this.queue, match].slice(0, 50);
  }

  private pickFromPool(): YtDlpMatch | undefined {
    if (!this.shuffle || this.pool.length === 0) {
      return undefined;
    }

    const candidates = this.pool.filter((match) => match.url !== this.current?.url);
    const pool = candidates.length > 0 ? candidates : this.pool;

    return pool[Math.floor(Math.random() * pool.length)];
  }

  private async handleIdle(): Promise<void> {
    if (this.stopping || this.mode !== 'ytdlp' || !this.current) {
      return;
    }

    if (Date.now() - this.lastStartAt < 3_000) {
      return;
    }

    const hasQueue = this.queue.length > 0 || (this.shuffle && this.pool.length > 0);

    if (hasQueue) {
      try {
        await this.next();

        return;
      } catch (error) {
        this.options.logger.warn(
          `spotify: gagal lanjut antrean (${error instanceof Error ? error.message : String(error)})`,
        );
      }
    }

    if (!this.repeat) {
      this.finished = true;
      this.applyLive(false);
      this.publishVoiceStatus(null);

      return;
    }

    try {
      await this.startYouTubeMatch(
        {
          url: this.current.url,
          title: this.current.label,
          durationMs: this.current.durationMs,
          channel: '',
        },
        false,
      );
      this.applyLive(true);
    } catch (error) {
      this.options.logger.error(
        `spotify: gagal ulang lagu (${error instanceof Error ? error.message : String(error)})`,
      );
    }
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

  private publishVoiceStatus(track: { title: string; artist?: string | null } | null): void {
    this.options.voiceStatus?.update(track);
  }

  private async syncLibrespotLive(): Promise<void> {
    const status = await this.api.status().catch(() => null);
    const track = status?.track ?? null;
    const playing = Boolean(track) && !status?.paused && !status?.stopped;

    this.publishVoiceStatus(
      track ? { title: track.name, artist: track.artist_names.join(', ') } : null,
    );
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
