import assert from 'node:assert/strict';
import test from 'node:test';
import type { GuildMember } from 'discord.js';
import type { InviteState } from '../features/welcome/invite.tracker';
import { runGuildMemberAdd } from './guild-member-add';

function member(bot: boolean): GuildMember {
  return { user: { bot }, guild: {} } as unknown as GuildMember;
}

test('bot tidak di-resolve invite-nya tapi tetap memperbarui jumlah member', async () => {
  let resolved = 0;
  let welcomed = 0;
  let synced = 0;

  await runGuildMemberAdd(
    {
      invites: {
        async resolve() {
          resolved += 1;
          return null;
        },
      },
      welcome: {
        async handle() {
          welcomed += 1;
          return { roleGranted: false, welcomed: false };
        },
      },
      memberCount: {
        requestSync() {
          synced += 1;
        },
      },
    },
    member(true),
  );

  assert.equal(resolved, 0);
  assert.equal(welcomed, 0);
  assert.equal(synced, 1);
});

test('member manusia meneruskan invite yang terdeteksi', async () => {
  const invite: InviteState = { code: 'abc', uses: 1, inviterId: '99' };
  let received: InviteState | null | undefined;

  await runGuildMemberAdd(
    {
      invites: {
        async resolve() {
          return invite;
        },
      },
      welcome: {
        async handle(_member, used) {
          received = used;
          return { roleGranted: true, welcomed: true };
        },
      },
      memberCount: {
        requestSync() {},
      },
    },
    member(false),
  );

  assert.deepEqual(received, invite);
});

test('kegagalan fetch invite tidak menggagalkan welcome', async () => {
  let called = false;

  await runGuildMemberAdd(
    {
      invites: {
        async resolve() {
          throw new Error('missing access');
        },
      },
      welcome: {
        async handle(_member, used) {
          called = true;
          assert.equal(used, null);
          return { roleGranted: true, welcomed: true };
        },
      },
      memberCount: {
        requestSync() {},
      },
    },
    member(false),
  );

  assert.equal(called, true);
});
