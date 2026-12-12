import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import type { SpotifyLogger } from './spotify.types';

export interface SpotifyAudioOptions {
  ffmpegBin: string;
  pipePath: string;
  bitrate: number;
  logger: SpotifyLogger;
}

export interface SpotifyAudioStream {
  stream: Readable;
  kill(): void;
}

const PCM_RATE = 44_100;
const OPUS_RATE = 48_000;

export function buildFfmpegArgs(
  options: Pick<SpotifyAudioOptions, 'pipePath' | 'bitrate'>,
): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-f',
    's16le',
    '-ar',
    String(PCM_RATE),
    '-ac',
    '2',
    '-i',
    options.pipePath,
    '-c:a',
    'libopus',
    '-b:a',
    `${options.bitrate}k`,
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
 * Baca PCM mentah dari FIFO go-librespot, encode Ogg/Opus ke stdout.
 * FFmpeg blok di open(FIFO) sampai writer muncul, jadi urutan start bebas.
 */
export function spawnSpotifyAudio(options: SpotifyAudioOptions): SpotifyAudioStream {
  const child = spawn(options.ffmpegBin, buildFfmpegArgs(options), {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let lastLog = 0;

  child.stderr?.on('data', (chunk: Buffer) => {
    const now = Date.now();
    if (now - lastLog < 10_000) {
      return;
    }

    lastLog = now;
    const text = chunk.toString().trim();
    if (text.length > 0) {
      options.logger.warn(`spotify: ffmpeg ${text.slice(0, 300)}`);
    }
  });

  child.on('error', (error) => {
    options.logger.error(`spotify: gagal spawn ffmpeg (${error.message})`);
  });

  child.on('exit', (code, signal) => {
    if (code !== 0 && signal === null) {
      options.logger.warn(`spotify: ffmpeg keluar dengan code ${code ?? 'null'}`);
    }
  });

  if (!child.stdout) {
    throw new Error('ffmpeg stdout tidak tersedia');
  }

  return {
    stream: child.stdout,
    kill: () => {
      child.kill('SIGKILL');
    },
  };
}
