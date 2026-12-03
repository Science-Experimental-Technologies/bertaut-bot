import assert from 'node:assert/strict';
import test from 'node:test';
import { MessageFlags, type APIEmbedField, type ButtonInteraction } from 'discord.js';
import { VerificationService, resolveVerificationRoles } from './verification.service';

interface LogEntry {
  title: string;
  description: string;
  fields?: APIEmbedField[];
}

function makeLogger() {
  const entries: LogEntry[] = [];
  const logger = {
    log: async (title: string, description: string, fields?: APIEmbedField[]) => {
      entries.push({ title, description, fields });
    },
  };

  return { logger, entries };
}

function makeMember(roles: string[], options: { addError?: Error } = {}) {
  const roleIds = new Set(roles);
  const added: string[][] = [];
  const removed: string[][] = [];
  const member = {
    id: 'user-1',
    user: { tag: 'user#0001' },
    roles: {
      cache: {
        has: (id: string) => roleIds.has(id),
        keys: () => roleIds.keys(),
      },
      add: async (ids: string[]) => {
        if (options.addError) {
          throw options.addError;
        }

        added.push(ids);
      },
      remove: async (ids: string[]) => {
        removed.push(ids);
      },
    },
  };

  return { member, added, removed };
}

function makeInteraction(member: unknown, guild: unknown) {
  const replies: Array<{ content: string; flags?: number }> = [];
  const edits: string[] = [];
  const deferred: Array<{ flags?: number }> = [];
  const interaction = {
    guild,
    user: { id: 'user-1' },
    deferReply: async (payload: { flags?: number }) => {
      deferred.push(payload);
    },
    editReply: async (payload: { content: string }) => {
      edits.push(payload.content);
    },
    reply: async (payload: { content: string; flags?: number }) => {
      replies.push(payload);
    },
  };

  return { interaction, replies, edits, deferred };
}

function service(logger: ReturnType<typeof makeLogger>['logger']) {
  return new VerificationService({
    config: { verifyRoleId: 'verify', tamuRoleId: 'tamu', generalChannelId: 'general' },
    logger,
  });
}

test('sudah terverifikasi tidak menambah role lagi', () => {
  assert.deepEqual(resolveVerificationRoles(['verify'], 'verify', 'tamu'), {
    add: [],
    remove: [],
  });
});

test('tamu dicabut saat verifikasi', () => {
  assert.deepEqual(resolveVerificationRoles(['tamu'], 'verify', 'tamu'), {
    add: ['verify'],
    remove: ['tamu'],
  });
});

test('tanpa tamu hanya menambah role verifikasi', () => {
  assert.deepEqual(resolveVerificationRoles([], 'verify', 'tamu'), {
    add: ['verify'],
    remove: [],
  });
});

test('handle menambah role verifikasi, mencabut tamu, dan mencatat log', async () => {
  const { member, added, removed } = makeMember(['tamu']);
  const { interaction, edits, deferred } = makeInteraction(member, {
    members: { fetch: async () => member },
  });
  const { logger, entries } = makeLogger();

  await service(logger).handle(interaction as unknown as ButtonInteraction);

  assert.deepEqual(deferred, [{ flags: MessageFlags.Ephemeral }]);
  assert.deepEqual(added, [['verify']]);
  assert.deepEqual(removed, [['tamu']]);
  assert.match(edits[0] ?? '', /Verifikasi berhasil/);
  assert.match(edits[0] ?? '', /<#general>/);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.title, '✅ Verifikasi baru');
  assert.equal(entries[0]?.fields?.[0]?.value, 'user#0001');
  assert.equal(entries[0]?.fields?.[1]?.value, '<@&verify>');
});

test('handle member yang sudah terverifikasi tidak mengubah role', async () => {
  const { member, added, removed } = makeMember(['verify']);
  const { interaction, edits } = makeInteraction(member, {
    members: { fetch: async () => member },
  });
  const { logger, entries } = makeLogger();

  await service(logger).handle(interaction as unknown as ButtonInteraction);

  assert.deepEqual(added, []);
  assert.deepEqual(removed, []);
  assert.match(edits[0] ?? '', /sudah terverifikasi/);
  assert.deepEqual(entries, []);
});

test('handle tanpa guild menolak secara ephemeral', async () => {
  const { interaction, replies } = makeInteraction(null, null);
  const { logger, entries } = makeLogger();

  await service(logger).handle(interaction as unknown as ButtonInteraction);

  assert.equal(replies.length, 1);
  assert.equal(replies[0]?.flags, MessageFlags.Ephemeral);
  assert.match(replies[0]?.content ?? '', /hanya bisa dilakukan di server/);
  assert.deepEqual(entries, []);
});

test('handle member tidak ditemukan membalas tanpa log', async () => {
  const { interaction, edits, deferred } = makeInteraction(null, {
    members: { fetch: async () => null },
  });
  const { logger, entries } = makeLogger();

  await service(logger).handle(interaction as unknown as ButtonInteraction);

  assert.deepEqual(deferred, [{ flags: MessageFlags.Ephemeral }]);
  assert.match(edits[0] ?? '', /Member tidak ditemukan/);
  assert.deepEqual(entries, []);
});

test('handle gagal menambah role mencatat error dan membalas gagal', async () => {
  const { member } = makeMember(['tamu'], { addError: new Error('boom') });
  const { interaction, edits } = makeInteraction(member, {
    members: { fetch: async () => member },
  });
  const { logger, entries } = makeLogger();

  await service(logger).handle(interaction as unknown as ButtonInteraction);

  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.title, '⚠️ Verifikasi gagal');
  assert.equal(entries[0]?.fields?.[0]?.value, 'boom');
  assert.match(edits[0] ?? '', /Verifikasi gagal/);
});
