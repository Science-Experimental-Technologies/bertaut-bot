import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { JsonRepository } from '../../core/repository';
import { TicketRecord, ticketSchema } from './ticket.schema';
import { TicketRepository } from './ticket.repository';

const logger = { error: () => {} };

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), 'bertaut-tickets-'));
  const file = path.join(dir, 'tickets.json');
  const repository = new TicketRepository(new JsonRepository(file, ticketSchema, logger));

  return { repository, file };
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

test('set, get, dan delete bekerja', async () => {
  const { repository } = await setup();

  await repository.set('user-1', record());
  assert.deepEqual(await repository.get('user-1'), record());

  await repository.delete('user-1');
  assert.equal(await repository.get('user-1'), null);
});

test('findByChannel menemukan record yang benar', async () => {
  const { repository } = await setup();

  await repository.set('user-1', record({ channelId: 'channel-1' }));
  await repository.set('user-2', record({ channelId: 'channel-2', userId: 'user-2' }));

  const found = await repository.findByChannel('channel-2');

  assert.equal(found?.[0], 'user-2');
  assert.equal(found?.[1].channelId, 'channel-2');
  assert.equal(await repository.findByChannel('tidak-ada'), null);
});

test('record lama dengan openedAt ISO string tetap terbaca', async () => {
  const { repository, file } = await setup();

  await writeFile(
    file,
    JSON.stringify({
      'user-1': {
        channelId: 'channel-1',
        userId: 'user-1',
        username: 'anna',
        openedAt: '2025-11-30T10:00:00.000Z',
      },
    }),
  );

  const found = await repository.get('user-1');

  assert.equal(found?.channelId, 'channel-1');
  assert.equal(found?.openedAt, '2025-11-30T10:00:00.000Z');
});

test('menyimpan record baru tidak menghapus record lama', async () => {
  const { repository, file } = await setup();

  await writeFile(
    file,
    JSON.stringify({
      'user-1': {
        channelId: 'channel-1',
        userId: 'user-1',
        username: 'anna',
        openedAt: '2025-11-30T10:00:00.000Z',
      },
    }),
  );

  await repository.set('user-2', record({ channelId: 'channel-2', userId: 'user-2' }));

  assert.equal((await repository.get('user-1'))?.channelId, 'channel-1');
  assert.equal((await repository.get('user-2'))?.channelId, 'channel-2');
});
