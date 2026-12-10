import { spawn, execFile } from 'node:child_process';
import type { Readable } from 'node:stream';
import { promisify } from 'node:util';
import type { SpotifyLogger } from './spotify.types';
import { toSpotifyUri } from './spotify.uri';

const execFileAsync = promisify(execFile);

const OPUS_RATE = 48_000;
const MAX_SEARCH_BUFFER = 4 * 1024 * 1024;

export interface YtDlpOptions {
  bin: string;
  ffmpegBin: string;
  bitrate: number;
  logger: SpotifyLogger;
  searchTimeoutMs?: number;
}

export interface YtDlpMatch {
  title: string;
  url: string;
  durationMs: number;
}

export interface YtDlpStream {
  stream: Readable;
  kill(): void;
}

/**
 * Pencarian dibatasi `ytsearch<count>:` supaya query user tidak pernah berubah
 * jadi playlist panjang. `--no-playlist` menahan link album/playlist.
 */
export function buildSearchArgs(query: string, count = 1): string[] {
  return [
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--skip-download',
    '--ignore-errors',
    '--print',
    '%(webpage_url)s',
    '--print',
    '%(title)s',
    '--print',
    '%(duration)s',
    `ytsearch${Math.max(1, count)}:${query}`,
  ];
}

export function buildStreamArgs(url: string): string[] {
  return ['--no-playlist', '--no-warnings', '--no-progress', '-f', 'bestaudio/best', '-o', '-', url];
}

export function buildTranscodeArgs(bitrate: number): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-i',
    'pipe:0',
    '-c:a',
    'libopus',
    '-b:a',
    `${bitrate}k`,
    '-ar',
    String(OPUS_RATE),
    '-ac',
    '2',
    '-f',
    'ogg',
    'pipe:1',
  ];
}

/**
 * Output `--print` tiga baris: URL, judul, lalu durasi detik. Baris kosong/aneh
 * dilewati, dan URL wajib http supaya pesan error yt-dlp tidak kebaca sebagai hasil.
 */
export function parseSearchOutput(raw: string): YtDlpMatch | null {
  return parseSearchList(raw)[0] ?? null;
}

export function parseSearchList(raw: string): YtDlpMatch[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const matches: YtDlpMatch[] = [];

  for (let index = 0; index + 2 < lines.length; index += 3) {
    const url = lines[index];
    const title = lines[index + 1];
    const seconds = Number.parseFloat(lines[index + 2]);

    if (url.startsWith('http') && title.length > 0) {
      matches.push({
        url,
        title,
        durationMs: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0,
      });
    }
  }

  return matches;
}

/** oEmbed publik Spotify: dapat judul lagu tanpa client id, secret, atau akun. */
export function buildOembedUrl(spotifyUrl: string): string {
  return `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`;
}

export function toOembedTarget(input: string): string | null {
  const uri = toSpotifyUri(input);

  if (!uri) {
    return null;
  }

  const [, kind, id] = uri.split(':');

  return `https://open.spotify.com/${kind}/${id}`;
}

export class YtDlpSource {
  private readonly options: YtDlpOptions;

  constructor(options: YtDlpOptions) {
    this.options = options;
  }

  /**
   * Link Spotify diubah jadi judul lewat oEmbed dulu, lalu dicari di YouTube.
   * Gagal oEmbed bukan alasan gagal putar: query mentah tetap dipakai.
   */
  async resolve(input: string): Promise<YtDlpMatch | null> {
    const matches = await this.resolveMany(input, 1);

    return matches[0] ?? null;
  }

  async resolveMany(input: string, count = 1): Promise<YtDlpMatch[]> {
    const query = await this.toQuery(input);
    const args = buildSearchArgs(query, count);

    try {
      const { stdout } = await execFileAsync(this.options.bin, args, {
        timeout: this.options.searchTimeoutMs ?? 45_000,
        maxBuffer: MAX_SEARCH_BUFFER,
      });

      return parseSearchList(stdout);
    } catch (error) {
      this.options.logger.warn(
        `spotify: yt-dlp search gagal (${error instanceof Error ? error.message : String(error)})`,
      );

      return [];
    }
  }

  async toQuery(input: string): Promise<string> {
    const target = toOembedTarget(input);

    if (!target) {
      return input.trim();
    }

    try {
      const response = await fetch(buildOembedUrl(target), {
        signal: AbortSignal.timeout(5_000),
      });

      if (!response.ok) {
        return input.trim();
      }

      const payload = (await response.json()) as { title?: unknown };
      const title = typeof payload.title === 'string' ? payload.title.trim() : '';

      return title.length > 0 ? title : input.trim();
    } catch {
      return input.trim();
    }
  }

  /**
   * yt-dlp ambil audio mentah ke stdout, FFmpeg transcode ke Ogg/Opus.
   * Dua proses diikat: kill() membunuh dua-duanya supaya tidak ada anak yatim.
   */
  open(url: string): YtDlpStream {
    const downloader = spawn(this.options.bin, buildStreamArgs(url), {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const transcoder = spawn(this.options.ffmpegBin, buildTranscodeArgs(this.options.bitrate), {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let lastDownloaderLog = 0;
    let lastTranscoderLog = 0;

    downloader.stderr?.on('data', (chunk: Buffer) => {
      const now = Date.now();
      if (now - lastDownloaderLog < 10_000) {
        return;
      }

      lastDownloaderLog = now;
      const text = chunk.toString().trim();
      if (text.length > 0) {
        this.options.logger.warn(`spotify: yt-dlp ${text.slice(0, 300)}`);
      }
    });

    transcoder.stderr?.on('data', (chunk: Buffer) => {
      const now = Date.now();
      if (now - lastTranscoderLog < 10_000) {
        return;
      }

      lastTranscoderLog = now;
      const text = chunk.toString().trim();
      if (text.length > 0) {
        this.options.logger.warn(`spotify: ffmpeg ${text.slice(0, 300)}`);
      }
    });

    downloader.on('error', (error) => {
      this.options.logger.error(`spotify: gagal spawn yt-dlp (${error.message})`);
    });

    transcoder.on('error', (error) => {
      this.options.logger.error(`spotify: gagal spawn ffmpeg (${error.message})`);
    });

    if (downloader.stdout && transcoder.stdin) {
      downloader.stdout.pipe(transcoder.stdin);
      // FFmpeg bisa tutup stdin duluan (lagu habis); EPIPE bukan kegagalan.
      transcoder.stdin.on('error', () => undefined);
    }

    if (!transcoder.stdout) {
      downloader.kill('SIGKILL');
      transcoder.kill('SIGKILL');
      throw new Error('ffmpeg stdout tidak tersedia');
    }

    return {
      stream: transcoder.stdout,
      kill: () => {
        downloader.kill('SIGKILL');
        transcoder.kill('SIGKILL');
      },
    };
  }
}
