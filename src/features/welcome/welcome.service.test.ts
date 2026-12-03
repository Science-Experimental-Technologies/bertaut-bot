import assert from 'node:assert/strict';
import test from 'node:test';
import type { APIEmbedField, GuildMember } from 'discord.js';
import type { InviteState } from './invite.tracker';
import { WelcomeService } from './welcome.service';
import type { WelcomeViews } from './welcome.views';

interface FakeCalls {
  roleAdds: string[];
  sends: unknown[];
  logs: { title: string; fields?: APIEmbedField[] }[];
}

interface FakeOptions {
  bot?: boolean;
  roles?: string[];
  channel?: (calls: FakeCalls) => unknown;
}

function fakeMember(options: FakeOptions = {}) {
  const calls: FakeCalls = { roleAdds: [], sends: [], logs: [] };
  const roles = new Set(options.roles ?? []);

  const member = {
    id: '42',
    user: { bot: options.bot ?? false, tag: 'user#0001' },
    guild: {
      channels: {
        fetch: async () => options.channel?.(calls) ?? null,
      },
    },
    roles: {
      cache: { has: (id: string) => roles.has(id) },
      add: async (id: string) => {
        calls.roleAdds.push(id);
        roles.add(id);
      },
    },
  } as unknown as GuildMember;

  return { member, calls };
}

function sendableChannel(calls: FakeCalls) {
  return {
    isTextBased: () => true,
    isSendable: () => true,
    send: async (payload: unknown) => {
      calls.sends.push(payload);
    },
  };
}

const views = {
  welcome: () => ({ toJSON: () => ({}) }),
} as unknown as WelcomeViews;

const invite: InviteState = { code: 'abc', uses: 3, inviterId: '99' };

function service(
  config: { welcomeChannelId: string; tamuRoleId: string },
  logs: FakeCalls['logs'],
) {
  return new WelcomeService({
    config,
    logger: {
      async log(title, _description, fields) {
        logs.push({ title, fields });
      },
    },
    views,
  });
}

test('member baru mendapat Guest dan pesan welcome', async () => {
  const { member, calls } = fakeMember({ channel: sendableChannel });
  const logs: FakeCalls['logs'] = [];

  const result = await service({ welcomeChannelId: 'welcome', tamuRoleId: 'guest' }, logs).handle(
    member,
    invite,
  );

  assert.deepEqual(result, { roleGranted: true, welcomed: true });
  assert.deepEqual(calls.roleAdds, ['guest']);
  assert.equal(calls.sends.length, 1);
  assert.equal(logs.length, 1);
  assert.equal(logs[0]?.fields?.[2]?.value, 'diberikan');
});

test('bot tidak diproses sama sekali', async () => {
  const { member, calls } = fakeMember({ bot: true, channel: sendableChannel });

  const result = await service({ welcomeChannelId: 'welcome', tamuRoleId: 'guest' }, []).handle(
    member,
    invite,
  );

  assert.deepEqual(result, { roleGranted: false, welcomed: false });
  assert.deepEqual(calls.roleAdds, []);
  assert.deepEqual(calls.sends, []);
});

test('Guest yang sudah ada tidak ditambahkan lagi', async () => {
  const { member, calls } = fakeMember({ roles: ['guest'] });

  const result = await service({ welcomeChannelId: '', tamuRoleId: 'guest' }, []).handle(
    member,
    invite,
  );

  assert.equal(result.roleGranted, false);
  assert.deepEqual(calls.roleAdds, []);
});

test('channel welcome hilang tetap memberikan Guest', async () => {
  const { member, calls } = fakeMember();

  const result = await service({ welcomeChannelId: 'welcome', tamuRoleId: 'guest' }, []).handle(
    member,
    invite,
  );

  assert.deepEqual(result, { roleGranted: true, welcomed: false });
  assert.deepEqual(calls.roleAdds, ['guest']);
});

test('channel yang tidak bisa dikirimi pesan dilewati', async () => {
  const { member, calls } = fakeMember({
    channel: () => ({ isTextBased: () => false, isSendable: () => false }),
  });

  const result = await service({ welcomeChannelId: 'welcome', tamuRoleId: '' }, []).handle(
    member,
    invite,
  );

  assert.deepEqual(result, { roleGranted: false, welcomed: false });
  assert.deepEqual(calls.sends, []);
});
