export interface SpotifyTrack {
  uri: string;
  name: string;
  artist_names: string[];
  album_name: string;
  album_cover_url: string | null;
  duration: number;
  position: number;
}

export interface SpotifyStatus {
  username: string;
  device_name: string;
  stopped: boolean;
  paused: boolean;
  buffering: boolean;
  volume: number;
  volume_steps: number;
  repeat_context: boolean;
  repeat_track: boolean;
  shuffle_context: boolean;
  context_name: string | null;
  context_uri: string | null;
  track: SpotifyTrack | null;
  next_track?: SpotifyTrack | null;
}

export interface SpotifyDeviceAuth {
  url: string;
  code: string;
  expires_at: string;
}

export interface SpotifyLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatTrackLine(track: SpotifyTrack): string {
  const artists = track.artist_names.join(', ');
  const suffix = artists.length > 0 ? ` - ${artists}` : '';

  return `${track.name}${suffix} [${formatDuration(track.duration)}]`;
}
