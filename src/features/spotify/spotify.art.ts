import type { SpotifyLogger } from './spotify.types';

export interface ArtworkInfo {
  cover: string | null;
  durationMs: number;
  title: string | null;
  artist: string | null;
}

interface ItunesResult {
  artworkUrl100?: string;
  trackTimeMillis?: number;
  trackName?: string;
  artistName?: string;
}

interface ItunesResponse {
  results?: ItunesResult[];
}

const EMPTY: ArtworkInfo = { cover: null, durationMs: 0, title: null, artist: null };
const CACHE_LIMIT = 200;

function cleanField(value: string | undefined): string | null {
  const text = value?.replace(/\s+/g, ' ').trim();

  return text ? text : null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * iTunes mencocokkan dengan longgar — kueri "instrumental study beat" bisa
 * balik jadi lagu populer yang tidak ada hubungannya. Judul/artis hasil
 * pencarian cuma dipakai kalau benar-benar muncul di kueri.
 */
export function metadataMatches(
  query: string,
  info: Pick<ArtworkInfo, 'title' | 'artist'>,
): boolean {
  const haystack = normalizeText(query);

  if (!haystack) {
    return false;
  }

  const needles = [info.artist, info.title]
    .filter((value): value is string => Boolean(value))
    .map((value) => normalizeText(value))
    .filter((value) => value.length >= 3);

  return needles.some((needle) => {
    if (haystack.includes(needle)) {
      return true;
    }

    const words = needle.split(' ').filter((word) => word.length >= 4);

    return words.length > 0 && words.every((word) => haystack.includes(word));
  });
}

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

/** ID video YouTube dari URL watch/shorts/embed/youtu.be. */
export function youtubeId(raw: string): string | null {
  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?[^#]*\bv=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/,
  );

  return match ? match[1] : null;
}

/**
 * Thumbnail YouTube sebagai cover cadangan. Kartu tetap punya gambar walau
 * iTunes tidak menemukan artwork-nya.
 */
export function youtubeThumbnail(raw: string): string | null {
  const id = youtubeId(raw);

  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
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
      title: cleanField(first?.trackName),
      artist: cleanField(first?.artistName),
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
