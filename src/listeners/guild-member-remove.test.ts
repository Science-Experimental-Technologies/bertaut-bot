import assert from 'node:assert/strict';
import test from 'node:test';
import type { GuildMember } from 'discord.js';
import { runGuildMemberRemove } from './guild-member-remove';

function member(id: string): GuildMember {
  return { id, user: { bot: false } } as unknown as GuildMember;
}

test('member keluar diteruskan ke welcome service', async () => {
  let received = '';

  await runGuildMemberRemove(
    {
      welcome: {
        async handleLeave(value) {
          received = value.id;
          return { goodbye: true };
        },
      },
    },
    member('42'),
  );

  assert.equal(received, '42');
});
