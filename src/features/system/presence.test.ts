import assert from 'node:assert/strict';
import test from 'node:test';
import { ActivityType, type PresenceData } from 'discord.js';
import {
  buildPresenceActivity,
  formatUptime,
  hostUptimeMs,
  startPresenceUpdater,
} from './presence';

test('formatUptime menampilkan menit, jam, dan hari', () => {
  assert.equal(formatUptime(0), '0m');
  assert.equal(formatUptime(59_999), '0m');
  assert.equal(formatUptime(60_000), '1m');
  assert.equal(formatUptime(3_600_000), '1h 00m');
  assert.equal(formatUptime(7_265_000), '2h 01m');
  assert.equal(formatUptime(90_060_000), '1d 1h 1m');
});

test('buildPresenceActivity menaruh uptime di activity Watching', () => {
  assert.deepEqual(buildPresenceActivity(7_265_000), {
    name: 'BERTAUT • uptime 2h 01m',
    type: ActivityType.Watching,
  });
});

test('startPresenceUpdater langsung mengirim presence dnd', () => {
  const sent: PresenceData[] = [];
  const timer = startPresenceUpdater(
    {
      setPresence(data: PresenceData) {
        sent.push(data);
      },
    },
    () => 0,
    60_000,
  );

  clearInterval(timer);

  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.status, 'dnd');
  assert.equal(sent[0]?.activities?.[0]?.name, 'BERTAUT • uptime 0m');
  assert.equal(sent[0]?.activities?.[0]?.type, ActivityType.Watching);
});

test('hostUptimeMs memakai uptime host dalam milidetik', () => {
  assert.equal(
    hostUptimeMs(() => 278_068),
    278_068_000,
  );
});

test('startPresenceUpdater memperbarui uptime tiap interval', () => {
  const sent: PresenceData[] = [];
  let uptime = 0;
  let tick: (() => void) | null = null;
  startPresenceUpdater(
    {
      setPresence(data: PresenceData) {
        sent.push(data);
      },
    },
    () => uptime,
    60_000,
    (callback) => {
      tick = callback;
      return {} as ReturnType<typeof setInterval>;
    },
  );

  uptime = 60_000;
  tick?.();

  assert.equal(sent.length, 2);
  assert.equal(sent[1]?.activities?.[0]?.name, 'BERTAUT • uptime 1m');
});
