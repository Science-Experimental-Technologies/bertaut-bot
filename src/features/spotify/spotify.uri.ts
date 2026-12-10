const URI_PATTERN = /^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]{22})$/;
const URL_PATTERN =
  /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{22})(?:[/?#]|$)/;

/**
 * Terima URI Spotify (`spotify:track:...`) atau link `open.spotify.com`,
 * balikin URI kanonik atau null kalau bukan objek Spotify yang didukung.
 */
export function toSpotifyUri(input: string): string | null {
  const raw = input.trim();

  if (raw.length === 0) {
    return null;
  }

  const uri = URI_PATTERN.exec(raw);
  if (uri) {
    return `spotify:${uri[1]}:${uri[2]}`;
  }

  const url = URL_PATTERN.exec(raw);
  if (url) {
    return `spotify:${url[1]}:${url[2]}`;
  }

  return null;
}

export function isSpotifyInput(input: string): boolean {
  return toSpotifyUri(input) !== null;
}
