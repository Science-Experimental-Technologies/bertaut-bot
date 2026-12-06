import os from 'node:os';
import { ActivityType, type ActivitiesOptions, type PresenceData } from 'discord.js';

export interface PresenceTarget {
  setPresence(data: PresenceData): unknown;
}

type IntervalScheduler = (callback: () => void, ms: number) => ReturnType<typeof setInterval>;

export function hostUptimeMs(readUptimeSec: () => number = () => os.uptime()): number {
  return Math.max(0, readUptimeSec()) * 1000;
}

export function formatUptime(ms: number): string {
  const totalMinutes = Math.floor(Math.max(0, ms) / 60_000);
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }

  return `${minutes}m`;
}

export function buildPresenceActivity(uptimeMs: number): ActivitiesOptions {
  return {
    name: `BERTAUT • uptime ${formatUptime(uptimeMs)}`,
    type: ActivityType.Watching,
  };
}

export function startPresenceUpdater(
  target: PresenceTarget,
  getUptimeMs: () => number,
  intervalMs = 60_000,
  schedule: IntervalScheduler = (callback, ms) => setInterval(callback, ms),
): ReturnType<typeof setInterval> {
  const update = (): void => {
    target.setPresence({
      status: 'dnd',
      activities: [buildPresenceActivity(getUptimeMs())],
    });
  };

  update();

  const timer = schedule(update, intervalMs);
  timer.unref?.();
  return timer;
}
