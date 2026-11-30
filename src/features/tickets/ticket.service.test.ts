import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { ButtonInteraction, Guild } from 'discord.js';
import { JsonRepository } from '../../core/repository';
import { TicketRecord, ticketSchema } from './ticket.schema';
import { TicketRepository } from './ticket.repository';
import { nextTicketName, TicketService, TicketServiceDeps } from './ticket.service';
import type { TicketViews } from './ticket.views';

const logger = {
  log: async () => {},
  error: () => {},
};

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), 'bertaut-tickets-'));
  const repository = new TicketRepository(
    new JsonRepository(path.join(dir, 'tickets.json'), ticketSchema, logger),
  );
  const deps: TicketServiceDeps = {
    config: {
      ticketCategoryId: 'category-1',
      staffRoleIds: ['staff-1'],
      staffPingRoleIds: ['ping-1'],
    },
    repository,
    logger,
    views: {} as TicketViews,
  };

  return { deps, repository, service: new TicketService(deps) };
}

function record(overrides: Partial<TicketRecord> = {}): TicketRecord {
  return {
    channelId: 'channel-1',
    userId: 'user-1',
    username: 'anna',
    openedAt: 1_795_900_000_000,
    ...overrides,
  };
}

test('nextTicketName memakai nama dasar lalu menambah sufiks', () => {
  assert.equal(nextTicketName([], 'anna'), 'ticket-anna');
  assert.equal(nextTicketName(['ticket-anna'], 'anna'), 'ticket-anna-2');
  assert.equal(nextTicketName(['ticket-anna', 'ticket-anna-2'], 'anna'), 'ticket-anna-3');
  assert.equal(nextTicketName([], 'Änna!'), 'ticket-nna');
});

test('open dengan tiket yang sudah ada tidak membuat channel', async () => {
  const { service, repository } = await setup();
  await repository.set('user-1', record());

  const replies: string[] = [];
  const created: unknown[] = [];
  const guild = {
    channels: {
      fetch: async () => ({ id: 'channel-1' }),
      create: async (options: unknown) => {
        created.push(options);
        return { id: 'channel-baru' };
      },
    },
    members: { fetch: async () => null },
    roles: { everyone: { id: 'everyone' } },
  };
  const interaction = {
    guild,
    user: { id: 'user-1' },
    deferReply: async () => {},
    editReply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
    reply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
  };

  await service.open(interaction as unknown as ButtonInteraction);

  assert.match(replies.join('\n'), /kamu sudah punya ticket/i);
  assert.equal(created.length, 0);
});

test('open tanpa guild menolak tanpa menyentuh repository', async () => {
  const { service } = await setup();

  const replies: string[] = [];
  const interaction = {
    guild: null,
    user: { id: 'user-1' },
    reply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
  };

  await service.open(interaction as unknown as ButtonInteraction);

  assert.match(replies.join('\n'), /hanya bisa dibuka di server/i);
});

test('cleanupStale menghapus record untuk channel yang sudah tidak ada', async () => {
  const { service, repository } = await setup();
  await repository.set('user-1', record({ channelId: 'channel-1' }));
  await repository.set('user-2', record({ channelId: 'channel-2', userId: 'user-2' }));

  const guild = {
    channels: {
      fetch: async (id: string) => (id === 'channel-1' ? { id } : null),
    },
  };

  const removed = await service.cleanupStale(guild as unknown as Guild);

  assert.equal(removed, 1);
  assert.equal(await repository.get('user-2'), null);
  assert.ok(await repository.get('user-1'));
});
