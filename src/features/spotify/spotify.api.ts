import type {
  SpotifyDeviceAuth,
  SpotifyLogger,
  SpotifyStatus,
  SpotifyTrack,
} from './spotify.types';

export class SpotifyApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
  }
}

export interface SpotifyApiOptions {
  host: string;
  port: number;
  logger: SpotifyLogger;
  timeoutMs?: number;
}

/**
 * Klien REST go-librespot. Base URL selalu loopback: daemon cuma denger di
 * 127.0.0.1, jadi nggak ada port yang kebuka ke internet.
 */
export class SpotifyApi {
  private readonly base: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: SpotifyApiOptions) {
    this.base = `http://${options.host}:${options.port}`;
    this.timeoutMs = options.timeoutMs ?? 5_000;
  }

  root(): Promise<{ playback_ready: boolean } | null> {
    return this.request<{ playback_ready: boolean }>('GET', '/');
  }

  status(): Promise<SpotifyStatus | null> {
    return this.request<SpotifyStatus>('GET', '/status');
  }

  deviceAuth(): Promise<SpotifyDeviceAuth | null> {
    return this.request<SpotifyDeviceAuth>('GET', '/auth/code');
  }

  setDeviceName(name: string): Promise<null> {
    return this.request<null>('POST', '/set_device_name', { name });
  }

  play(uri: string, position = 0): Promise<null> {
    return this.request<null>('POST', '/player/play', { uri, position });
  }

  resume(): Promise<null> {
    return this.request<null>('POST', '/player/resume');
  }

  pause(): Promise<null> {
    return this.request<null>('POST', '/player/pause');
  }

  stop(): Promise<null> {
    return this.request<null>('POST', '/player/stop');
  }

  next(): Promise<null> {
    return this.request<null>('POST', '/player/next');
  }

  previous(): Promise<null> {
    return this.request<null>('POST', '/player/prev');
  }

  seek(position: number): Promise<null> {
    return this.request<null>('POST', '/player/seek', { position });
  }

  addToQueue(uri: string): Promise<null> {
    return this.request<null>('POST', '/player/add_to_queue', { uri });
  }

  async searchTracks(query: string, limit = 5): Promise<SpotifyTrack[]> {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    const data = await this.request<SpotifyTrack[] | { tracks?: SpotifyTrack[] }>(
      'GET',
      `/search/tracks?${params.toString()}`,
    );

    if (Array.isArray(data)) {
      return data;
    }

    return data?.tracks ?? [];
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T | null> {
    const signal = AbortSignal.timeout(this.timeoutMs);

    const response = await fetch(`${this.base}${path}`, {
      method,
      signal,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (response.status === 204) {
      return null;
    }

    const text = await response.text();

    if (!response.ok) {
      const detail = text.trim().slice(0, 200);
      throw new SpotifyApiError(
        response.status,
        `${method} ${path} gagal (${response.status})${detail ? `: ${detail}` : ''}`,
      );
    }

    if (text.trim().length === 0) {
      return null;
    }

    return JSON.parse(text) as T;
  }
}

export function describeSpotifyError(error: unknown): string {
  if (error instanceof SpotifyApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.name === 'TimeoutError' || error.name === 'AbortError'
      ? 'go-librespot tidak merespons (timeout)'
      : error.message;
  }

  return String(error);
}
