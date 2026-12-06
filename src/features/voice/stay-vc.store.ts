import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export interface StayVcState {
  guildId: string;
  channelId: string;
  joinedAt: number;
}

function isSnowflake(value: unknown): value is string {
  return typeof value === 'string' && /^\d{17,20}$/.test(value);
}

function isState(value: unknown): value is StayVcState {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const state = value as Record<string, unknown>;

  return (
    isSnowflake(state.guildId) &&
    isSnowflake(state.channelId) &&
    typeof state.joinedAt === 'number' &&
    Number.isFinite(state.joinedAt) &&
    state.joinedAt > 0
  );
}

export class StayVcStore {
  constructor(private readonly filePath: string) {}

  read(): StayVcState | null {
    let raw: string;

    try {
      raw = readFileSync(this.filePath, 'utf8');
    } catch {
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      return isState(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  write(state: StayVcState): void {
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    writeFileSync(temporary, JSON.stringify(state), 'utf8');
    renameSync(temporary, this.filePath);
  }

  clear(): void {
    rmSync(this.filePath, { force: true });
  }
}
