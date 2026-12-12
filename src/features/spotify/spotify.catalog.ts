import type { SpotifyLogger } from './spotify.types';

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SEARCH_URL = 'https://api.spotify.com/v1/search';

export interface CatalogTrack {
  title: string;
  artists: string;
  durationMs: number;
  cover: string | null;
  url: string;
}

export interface CatalogOptions {
  clientId: string;
  clientSecret: string;
  market: string;
  logger: SpotifyLogger;
}

interface TokenPayload {
  access_token?: unknown;
  expires_in?: unknown;
}

interface SearchPayload {
  tracks?: {
    items?: Array<{
      name?: unknown;
      duration_ms?: unknown;
      artists?: Array<{ name?: unknown }>;
      album?: { images?: Array<{ url?: unknown }> };
      external_urls?: { spotify?: unknown };
    }>;
  };
}

/**
 * Client Credentials cuma butuh app Spotify gratis, bukan akun Premium: token
 * aplikasi dipakai untuk katalog, audio tetap dari YouTube.
 */
export class SpotifyCatalog {
  private readonly options: CatalogOptions;
  private token = '';
  private expiresAt = 0;

  constructor(options: CatalogOptions) {
    this.options = options;
  }

  get enabled(): boolean {
    return this.options.clientId.length > 0 && this.options.clientSecret.length > 0;
  }

  async search(query: string): Promise<CatalogTrack | null> {
    if (!this.enabled) {
      return null;
    }

    const token = await this.accessToken();

    if (!token) {
      return null;
    }

    const url = new URL(SEARCH_URL);
    url.searchParams.set('q', query);
    url.searchParams.set('type', 'track');
    url.searchParams.set('limit', '1');
    url.searchParams.set('market', this.options.market);

    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(6_000),
      });

      if (!response.ok) {
        this.options.logger.warn(`spotify: katalog ${response.status}`);
        return null;
      }

      const payload = (await response.json()) as SearchPayload;
      const item = payload.tracks?.items?.[0];

      if (!item) {
        return null;
      }

      const title = typeof item.name === 'string' ? item.name.trim() : '';
      const artists = (item.artists ?? [])
        .map((artist) => (typeof artist.name === 'string' ? artist.name.trim() : ''))
        .filter((name) => name.length > 0)
        .join(', ');
      const durationMs = typeof item.duration_ms === 'number' ? item.duration_ms : 0;
      const cover: string | null =
        typeof item.album?.images?.[0]?.url === 'string'
          ? (item.album.images[0].url as string)
          : null;
      const spotifyUrl =
        typeof item.external_urls?.spotify === 'string' ? item.external_urls.spotify : '';

      if (!title) {
        return null;
      }

      return {
        title,
        artists,
        durationMs,
        cover,
        url: spotifyUrl,
      };
    } catch (error) {
      this.options.logger.warn(
        `spotify: katalog gagal (${error instanceof Error ? error.message : String(error)})`,
      );

      return null;
    }
  }

  private async accessToken(): Promise<string | null> {
    if (this.token && Date.now() < this.expiresAt) {
      return this.token;
    }

    const basic = Buffer.from(
      `${this.options.clientId}:${this.options.clientSecret}`,
      'utf8',
    ).toString('base64');

    try {
      const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(6_000),
      });

      if (!response.ok) {
        this.options.logger.warn(`spotify: token katalog ${response.status}`);
        return null;
      }

      const payload = (await response.json()) as TokenPayload;
      const token = typeof payload.access_token === 'string' ? payload.access_token : '';
      const expires = typeof payload.expires_in === 'number' ? payload.expires_in : 3600;

      if (!token) {
        return null;
      }

      this.token = token;
      this.expiresAt = Date.now() + Math.max(60, expires - 60) * 1000;

      return token;
    } catch (error) {
      this.options.logger.warn(
        `spotify: token katalog gagal (${error instanceof Error ? error.message : String(error)})`,
      );

      return null;
    }
  }
}
