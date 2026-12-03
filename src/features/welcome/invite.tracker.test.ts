import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InviteTracker,
  resolveUsedInvite,
  snapshotInvites,
  type InviteGuild,
  type InviteLike,
} from './invite.tracker';

function invite(code: string, uses: number | null, inviterId: string | null = '1'): InviteLike {
  return { code, uses, inviterId };
}

test('memilih invite yang uses-nya naik', () => {
  const previous = snapshotInvites([invite('abc', 4), invite('def', 2)]);
  const result = resolveUsedInvite(previous, [invite('abc', 5), invite('def', 2)]);

  assert.equal(result.used?.code, 'abc');
  assert.equal(result.used?.uses, 5);
});

test('invite baru dengan uses 1 dianggap dipakai', () => {
  const previous = snapshotInvites([invite('old', 9)]);
  const result = resolveUsedInvite(previous, [invite('new', 1), invite('old', 9)]);

  assert.equal(result.used?.code, 'new');
});

test('tanpa kenaikan uses tidak ada invite yang dipakai', () => {
  const previous = snapshotInvites([invite('abc', 4)]);
  const result = resolveUsedInvite(previous, [invite('abc', 4)]);

  assert.equal(result.used, null);
  assert.equal(result.next.get('abc')?.uses, 4);
});

test('uses null dinormalisasi menjadi 0', () => {
  const result = resolveUsedInvite(new Map(), [invite('abc', null)]);

  assert.equal(result.used, null);
  assert.equal(result.next.get('abc')?.uses, 0);
});

test('tracker memakai baseline seed lalu mendeteksi join', async () => {
  let invites = new Map([['abc', invite('abc', 4, '99')]]);
  const guild = {
    invites: { fetch: async () => invites },
  } as unknown as InviteGuild;
  const tracker = new InviteTracker();

  await tracker.seed(guild);
  assert.equal(await tracker.resolve(guild), null);

  invites = new Map([['abc', invite('abc', 5, '99')]]);
  const used = await tracker.resolve(guild);

  assert.equal(used?.code, 'abc');
  assert.equal(used?.inviterId, '99');
});

test('inviteCreate dan inviteDelete memperbarui cache', async () => {
  const tracker = new InviteTracker();
  tracker.handleCreate(invite('abc', 0));

  const guild = {
    invites: { fetch: async () => new Map([['abc', invite('abc', 1)]]) },
  } as unknown as InviteGuild;

  assert.equal((await tracker.resolve(guild))?.code, 'abc');

  tracker.handleDelete({ code: 'abc' });

  assert.equal(
    await tracker.resolve({
      invites: { fetch: async () => new Map() },
    }),
    null,
  );
});
