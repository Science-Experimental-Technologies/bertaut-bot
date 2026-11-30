import { LogLevel } from '@sapphire/framework';

const LEVELS: Record<string, LogLevel> = {
  trace: LogLevel.Trace,
  debug: LogLevel.Debug,
  info: LogLevel.Info,
  warn: LogLevel.Warn,
  error: LogLevel.Error,
  fatal: LogLevel.Fatal,
};

export function resolveLogLevel(raw?: string): LogLevel {
  const key = (raw ?? '').trim().toLowerCase();

  return LEVELS[key] ?? LogLevel.Info;
}
