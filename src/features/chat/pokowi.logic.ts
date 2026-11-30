const DISCORD_REPLY_LIMIT = 1900;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchesPrefix(content: string, prefix: string): string | null {
  const pattern = new RegExp(`^\\s*${escapeRegExp(prefix)}\\b[\\s,:.\\-–—]*`, 'i');

  if (!pattern.test(content)) {
    return null;
  }

  return content.replace(pattern, '').trim();
}

export function truncateForDiscord(text: string, limit = DISCORD_REPLY_LIMIT): string {
  const value = text.trim();

  if (value.length <= limit) {
    return value;
  }

  return `${value.slice(0, Math.max(0, limit - 1)).trimEnd()}…`;
}

export class Cooldown {
  private readonly last = new Map<string, number>();

  constructor(private readonly ms: number) {}

  take(userId: string, now = Date.now()): boolean {
    const previous = this.last.get(userId);

    if (previous !== undefined && now - previous < this.ms) {
      return false;
    }

    this.last.set(userId, now);
    return true;
  }
}
