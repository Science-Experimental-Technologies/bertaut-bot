import { execFile, spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { SpotifyLogger } from './spotify.types';

const execFileAsync = promisify(execFile);

export type SpawnFunction = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess;

export interface SpotifyDaemonOptions {
  bin: string;
  configDir: string;
  pipePath: string;
  deviceName: string;
  bitrate: number;
  apiHost: string;
  apiPort: number;
  logger: SpotifyLogger;
  spawn?: SpawnFunction;
  makeFifo?: (fifoPath: string) => Promise<void>;
  restartBaseMs?: number;
  restartMaxMs?: number;
}

export interface DaemonConfigInput {
  deviceName: string;
  pipePath: string;
  bitrate: number;
  apiHost: string;
  apiPort: number;
}

function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function buildDaemonConfig(input: DaemonConfigInput): string {
  return [
    `device_name: ${quote(input.deviceName)}`,
    'device_type: computer',
    'audio_backend: pipe',
    `audio_output_pipe: ${quote(input.pipePath)}`,
    'audio_output_pipe_format: s16le',
    'audio_output_pipe_wait_for_reader: true',
    `bitrate: ${input.bitrate}`,
    'zeroconf_enabled: false',
    'credentials:',
    '  type: device_auth',
    'server:',
    '  enabled: true',
    `  address: ${input.apiHost}`,
    `  port: ${input.apiPort}`,
    'search:',
    '  enabled: true',
    'logging:',
    '  level: info',
    '',
  ].join('\n');
}

/**
 * Supervisi proses go-librespot: siapin FIFO, tulis config sekali, spawn,
 * restart dengan exponential backoff kalau mati.
 */
export class SpotifyDaemon {
  private readonly options: SpotifyDaemonOptions;
  private readonly spawnFn: SpawnFunction;
  private readonly makeFifo: (fifoPath: string) => Promise<void>;
  private readonly restartBaseMs: number;
  private readonly restartMaxMs: number;

  private child: ChildProcess | null = null;
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private stopping = false;
  private attempts = 0;
  private spawnedAt = 0;

  constructor(options: SpotifyDaemonOptions) {
    this.options = options;
    this.spawnFn = options.spawn ?? (spawn as SpawnFunction);
    this.makeFifo =
      options.makeFifo ??
      (async (fifoPath: string) => {
        await execFileAsync('mkfifo', [fifoPath]);
      });
    this.restartBaseMs = options.restartBaseMs ?? 5_000;
    this.restartMaxMs = options.restartMaxMs ?? 60_000;
  }

  get configPath(): string {
    return path.join(this.options.configDir, 'config.yml');
  }

  async start(): Promise<void> {
    if (this.started) {
      return;
    }

    this.started = true;
    this.stopping = false;

    try {
      await mkdir(this.options.configDir, { recursive: true });
      await this.ensureConfig();
      await this.ensureFifo();
    } catch (error) {
      this.options.logger.error(
        `spotify: gagal menyiapkan daemon (${error instanceof Error ? error.message : String(error)})`,
      );
      this.scheduleRestart();
      return;
    }

    this.spawnChild();
  }

  stop(): void {
    this.stopping = true;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    this.child?.kill('SIGTERM');
    this.child = null;
  }

  private async ensureConfig(): Promise<void> {
    const existing = await stat(this.configPath).catch(() => null);

    if (existing) {
      return;
    }

    const body = buildDaemonConfig({
      deviceName: this.options.deviceName,
      pipePath: this.options.pipePath,
      bitrate: this.options.bitrate,
      apiHost: this.options.apiHost,
      apiPort: this.options.apiPort,
    });

    await writeFile(this.configPath, body, 'utf8');
    this.options.logger.info(`spotify: config ditulis ke ${this.configPath}`);
  }

  private async ensureFifo(): Promise<void> {
    await mkdir(path.dirname(this.options.pipePath), { recursive: true });

    const existing = await stat(this.options.pipePath).catch(() => null);

    if (existing?.isFIFO()) {
      return;
    }

    if (existing) {
      await unlink(this.options.pipePath);
    }

    await this.makeFifo(this.options.pipePath);
    this.options.logger.info(`spotify: FIFO dibuat di ${this.options.pipePath}`);
  }

  private spawnChild(): void {
    if (this.stopping) {
      return;
    }

    let child: ChildProcess;

    try {
      child = this.spawnFn(this.options.bin, ['--config_dir', this.options.configDir], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      this.options.logger.error(
        `spotify: gagal spawn ${this.options.bin} (${error instanceof Error ? error.message : String(error)})`,
      );
      this.scheduleRestart();
      return;
    }

    this.child = child;
    this.spawnedAt = Date.now();
    this.options.logger.info(`spotify: go-librespot jalan (pid ${child.pid ?? '?'})`);

    this.pipeLines(child.stdout, (line) => this.options.logger.info(`spotify: ${line}`));
    this.pipeLines(child.stderr, (line) => this.options.logger.info(`spotify: ${line}`));

    child.on('error', (error) => {
      this.options.logger.error(`spotify: proses error (${error.message})`);
    });

    child.on('exit', (code, signal) => {
      this.child = null;

      if (this.stopping) {
        return;
      }

      const lifetime = Date.now() - this.spawnedAt;
      if (lifetime > 60_000) {
        this.attempts = 0;
      }

      this.options.logger.warn(
        `spotify: go-librespot berhenti (code ${code ?? 'null'}, signal ${signal ?? 'null'}), restart`,
      );
      this.scheduleRestart();
    });
  }

  private scheduleRestart(): void {
    if (this.stopping || this.timer) {
      return;
    }

    const delay = Math.min(this.restartBaseMs * 2 ** this.attempts, this.restartMaxMs);
    this.attempts += 1;

    this.timer = setTimeout(() => {
      this.timer = null;
      this.spawnChild();
    }, delay);
    this.timer.unref();
  }

  private pipeLines(
    stream: NodeJS.ReadableStream | null,
    onLine: (line: string) => void,
  ): void {
    if (!stream) {
      return;
    }

    let buffer = '';

    stream.on('data', (chunk: Buffer | string) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.length > 0) {
          onLine(trimmed.slice(0, 300));
        }
      }
    });
  }
}
