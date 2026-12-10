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
  channel: string;
  cover?: string | null;
}

export interface MusicTarget {
  title?: string;
  artists?: string;
  durationMs?: number;
}

export interface YtDlpStream {
  stream: Readable;
  kill(): void;
}

/** Filter kategori "Music" di halaman hasil YouTube. */
const MUSIC_FILTER = 'EgIQAQ%3D%3D';

export function buildSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=${MUSIC_FILTER}`;
}

/**
 * Query dijalankan lewat halaman hasil YouTube yang sudah difilter kategori
 * Musik, bukan `ytsearch:` polos yang gampang nyangkut vlog, reaksi, atau cover.
 * Empat baris `--print` per entri: URL, judul, durasi detik, channel.
 */
export function buildSearchArgs(query: string, count = 1): string[] {
  return [
    '--no-warnings',
    '--no-progress',
    '--skip-download',
    '--ignore-errors',
    '--playlist-end',
    String(Math.max(1, count)),
    '--print',
    '%(webpage_url)s',
    '--print',
    '%(title)s',
    '--print',
    '%(duration)s',
    '--print',
    '%(uploader)s',
    buildSearchUrl(query),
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
 * Output `--print` empat baris: URL, judul, durasi detik, channel. Baris
 * kosong/aneh dilewati, dan URL wajib http supaya error yt-dlp tidak kebaca
 * sebagai hasil pencarian.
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

  for (let index = 0; index + 3 < lines.length; index += 4) {
    const url = lines[index];
    const title = lines[index + 1];
    const seconds = Number.parseFloat(lines[index + 2]);
    const channel = lines[index + 3];

    if (url.startsWith('http') && title.length > 0) {
      matches.push({
        url,
        title,
        durationMs: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0,
        channel: channel ?? '',
      });
    }
  }

  return matches;
}

const NOISE = /\b(cover|karaoke|instrumental|reaction|tutorial|lesson|parody|meme|shorts)\b/i;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Skor kandidat: channel "- Topic" (rilis resmi) dan durasi yang cocok dengan
 * katalog Spotify menang; judul yang jelas bukan musik dibuang.
 */
export function scoreMatch(match: YtDlpMatch, target: MusicTarget): number {
  const text = `${match.title} ${match.channel}`.toLowerCase();
  let score = 0;

  if (/-\s*topic$/i.test(match.channel.trim())) {
    score += 40;
  }

  if (NOISE.test(text)) {
    score -= 60;
  }

  if (target.title) {
    const wanted = normalize(target.title);
    if (wanted.length > 0 && normalize(match.title).includes(wanted)) {
      score += 40;
    }
  }

  if (target.artists) {
    for (const artist of target.artists.split(',')) {
      const wanted = normalize(artist);
      if (wanted.length > 0 && text.includes(wanted)) {
        score += 10;
      }
    }
  }

  if (target.durationMs && match.durationMs > 0) {
    const diff = Math.abs(match.durationMs - target.durationMs);

    if (diff <= 5_000) {
      score += 30;
    } else if (diff <= 15_000) {
      score += 15;
    } else if (diff > 60_000) {
      score -= 20;
    }
  }

  return score;
}

export function pickBest(matches: YtDlpMatch[], target: MusicTarget): YtDlpMatch | null {
  let best: YtDlpMatch | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const match of matches) {
    const score = scoreMatch(match, target);

    if (score > bestScore) {
      best = match;
      bestScore = score;
    }
  }

  return best;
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

    return this.search(query, count);
  }

  /**
   * Pencarian terarah: ambil beberapa kandidat dari kategori Musik, lalu pilih
   * yang paling cocok dengan metadata katalog Spotify (judul, artis, durasi).
   */
  async resolveMusic(query: string, target: MusicTarget, count = 5): Promise<YtDlpMatch | null> {
    const matches = await this.search(query, count);

    return pickBest(matches, target);
  }

  private async search(query: string, count: number): Promise<YtDlpMatch[]> {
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
