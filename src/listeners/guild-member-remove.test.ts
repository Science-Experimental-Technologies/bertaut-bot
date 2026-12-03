import assert from 'node:assert/strict';
import test from 'node:test';
import type { GuildMember } from 'discord.js';
import { runGuildMemberRemove } from './guild-member-remove';

function member(id: string): GuildMember {
  return { id, user: { bot: false }, guild: {} } as unknown as GuildMember;
}

test('member keluar diteruskan ke welcome service dan memperbarui jumlah member', async () => {
  let received = '';
  let synced = 0;

  await runGuildMemberRemove(
    {
      welcome: {
        async handleLeave(value) {
          received = value.id;
          return { goodbye: true };
        },
      },
      memberCount: {
        requestSync() {
          synced += 1;
        },
      },
    },
    member('42'),
  );

  assert.equal(received, '42');
  assert.equal(synced, 1);
});
