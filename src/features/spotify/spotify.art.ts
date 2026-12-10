import type { SpotifyLogger } from './spotify.types';

export interface ArtworkInfo {
  cover: string | null;
  durationMs: number;
}

interface ItunesResult {
  artworkUrl100?: string;
  trackTimeMillis?: number;
}

interface ItunesResponse {
  results?: ItunesResult[];
}

const EMPTY: ArtworkInfo = { cover: null, durationMs: 0 };
const CACHE_LIMIT = 200;

/**
 * Cover persegi dari iTunes Search (publik, tanpa key). YouTube cuma kasih
 * thumbnail 16:9, sedangkan embed butuh rasio 1:1.
 */
export function artworkUrl(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }

  return raw.replace(/\/\d+x\d+bb\./, '/600x600bb.');
}

export async function lookupArtwork(
  query: string,
  logger: SpotifyLogger,
  cache: Map<string, ArtworkInfo> = new Map(),
): Promise<ArtworkInfo> {
  const key = query.trim().toLowerCase();

  if (!key) {
    return EMPTY;
  }

  const cached = cache.get(key);

  if (cached) {
    return cached;
  }

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(key)}&entity=song&limit=1&country=ID`;

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(4_000),
      headers: { accept: 'application/json' },
    });

    if (!response.ok) {
      return EMPTY;
    }

    const body = (await response.json()) as ItunesResponse;
    const first = body.results?.[0];
    const info: ArtworkInfo = {
      cover: artworkUrl(first?.artworkUrl100),
      durationMs: typeof first?.trackTimeMillis === 'number' ? first.trackTimeMillis : 0,
    };

    if (cache.size >= CACHE_LIMIT) {
      cache.clear();
    }

    cache.set(key, info);

    return info;
  } catch (error) {
    logger.warn(`spotify: cover iTunes gagal (${(error as Error).message})`);

    return EMPTY;
  }
}
