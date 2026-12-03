import assert from 'node:assert/strict';
import test from 'node:test';
import { ChannelType, Collection, PermissionFlagsBits, type Guild } from 'discord.js';
import { MemberCountService, type MemberCountServiceConfig } from './member-count.service';

interface FakeVoiceChannel {
  id: string;
  name: string;
  type: ChannelType;
  setName(name: string, reason?: string): Promise<void>;
}

function fakeChannel(id: string, name: string, names: string[]): FakeVoiceChannel {
  return {
    id,
    name,
    type: ChannelType.GuildVoice,
    async setName(next: string) {
      this.name = next;
      names.push(next);
    },
  };
}

function fakeGuild(options: { memberCount?: number; channels?: FakeVoiceChannel[] } = {}) {
  const creates: Array<Record<string, unknown>> = [];
  const channels = new Collection<string, unknown>();

  for (const channel of options.channels ?? []) {
    channels.set(channel.id, channel);
  }

  const guild = {
    memberCount: options.memberCount ?? 12,
    roles: { everyone: { id: 'everyone' } },
    channels: {
      cache: channels,
      async fetch(id?: string) {
        if (id) {
          return channels.get(id) ?? null;
        }

        return channels;
      },
      async create(payload: Record<string, unknown>) {
        creates.push(payload);
        const channel = fakeChannel(`created-${creates.length}`, String(payload.name), []);
        channels.set(channel.id, channel);
        return channel;
      },
    },
  } as unknown as Guild;

  return { guild, creates };
}

function makeService(
  config: Partial<MemberCountServiceConfig> = {},
  options: {
    now?: () => number;
    setTimer?: (callback: () => void, ms: number) => NodeJS.Timeout;
    clearTimer?: (timer: NodeJS.Timeout) => void;
    warn?: (message: string) => void;
  } = {},
) {
  return new MemberCountService({
    config: { channelId: '', categoryId: 'info', cooldownMs: 600_000, ...config },
    logger: { warn: options.warn ?? (() => {}) },
    now: options.now,
    setTimer: options.setTimer,
    clearTimer: options.clearTimer,
  });
}

test('ensure mengganti nama channel yang sudah ada', async () => {
  const names: string[] = [];
  const channel = fakeChannel('members', 'Members: 10', names);
  const { guild, creates } = fakeGuild({ memberCount: 12, channels: [channel] });

  await makeService({ channelId: 'members' }, { now: () => 600_000 }).ensure(guild);

  assert.deepEqual(names, ['Members: 12']);
  assert.equal(creates.length, 0);
});

test('nama channel memakai pemisah ribuan', async () => {
  const names: string[] = [];
  const channel = fakeChannel('members', 'Members: 1.000', names);
  const { guild } = fakeGuild({ memberCount: 1234, channels: [channel] });

  await makeService({ channelId: 'members' }, { now: () => 600_000 }).ensure(guild);

  assert.deepEqual(names, ['Members: 1.234']);
});

test('ensure menemukan channel berdasarkan prefix kalau ID kosong', async () => {
  const names: string[] = [];
  const channel = fakeChannel('members', 'Members: 10', names);
  const { guild, creates } = fakeGuild({ memberCount: 12, channels: [channel] });

  await makeService({ channelId: '' }, { now: () => 600_000 }).ensure(guild);

  assert.deepEqual(names, ['Members: 12']);
  assert.equal(creates.length, 0);
});

test('ensure membuat voice channel terkunci kalau belum ada', async () => {
  const { guild, creates } = fakeGuild({ memberCount: 7 });

  await makeService({ cooldownMs: 600_000 }, { now: () => 0 }).ensure(guild);

  assert.equal(creates.length, 1);
  assert.equal(creates[0]?.name, 'Members: 7');
  assert.equal(creates[0]?.type, ChannelType.GuildVoice);
  assert.equal(creates[0]?.parent, 'info');
  assert.deepEqual(creates[0]?.permissionOverwrites, [
    { id: 'everyone', deny: [PermissionFlagsBits.Connect] },
  ]);
});

test('sync tidak mengganti nama kalau sudah sesuai', async () => {
  const names: string[] = [];
  const channel = fakeChannel('members', 'Members: 12', names);
  const { guild } = fakeGuild({ memberCount: 12, channels: [channel] });

  await makeService({ channelId: 'members' }, { now: () => 600_000 }).ensure(guild);

  assert.deepEqual(names, []);
});

test('sync menunda rename berikutnya sampai cooldown habis', async () => {
  const names: string[] = [];
  const channel = fakeChannel('members', 'Members: 10', names);
  const { guild } = fakeGuild({ memberCount: 12, channels: [channel] });
  let now = 600_000;
  const timers: Array<{ callback: () => void; ms: number }> = [];

  const service = makeService(
    { channelId: 'members' },
    {
      now: () => now,
      setTimer: (callback, ms) => {
        timers.push({ callback, ms });
        return { unref() {} } as unknown as NodeJS.Timeout;
      },
      clearTimer: () => {},
    },
  );

  await service.ensure(guild);
  assert.deepEqual(names, ['Members: 12']);

  (guild as unknown as { memberCount: number }).memberCount = 13;
  now += 1_000;
  await service.sync(guild);

  assert.deepEqual(names, ['Members: 12']);
  assert.equal(timers.length, 1);
  assert.equal(timers[0]?.ms, 599_000);

  now += 599_000;
  timers[0]?.callback();
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(names, ['Members: 12', 'Members: 13']);
});

test('ensure mencatat warning kalau rename gagal tanpa melempar', async () => {
  const warnings: string[] = [];
  const channel = fakeChannel('members', 'Members: 10', []);
  channel.setName = async () => {
    throw new Error('rate limited');
  };
  const { guild } = fakeGuild({ memberCount: 12, channels: [channel] });

  await makeService(
    { channelId: 'members' },
    { now: () => 600_000, warn: (message) => warnings.push(message) },
  ).ensure(guild);

  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /rate limited/);
});
