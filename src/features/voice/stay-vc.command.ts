export function parseVoiceChannelId(input: string): string | null {
  const match = /^(?:<#)?(\d{17,20})>?$/.exec(input.trim());
  return match?.[1] ?? null;
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}
