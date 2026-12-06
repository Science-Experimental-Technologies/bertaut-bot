export type StayVcPhase = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface StayVcConnection {
  readonly status: string;
  destroy(): void;
  onStateChange(listener: (status: string) => void): () => void;
}

export interface StayVcConnector {
  connect(guildId: string, channelId: string): Promise<StayVcConnection>;
}

export interface StayVcSnapshot {
  phase: StayVcPhase;
  channelId: string | null;
  joinedAt: number | null;
  attempts: number;
  lastError: string | null;
  retryDelayMs: number;
}

export interface StayVcLogger {
  error(message: unknown): void;
  warn(message: unknown): void;
  info(message: unknown): void;
}
