import assert from 'node:assert/strict';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { z } from 'zod';
import { JsonRepository } from './repository';

const schema = z.object({ id: z.string(), name: z.string() });
const value = { id: '1', name: 'alpha' };

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), 'bertaut-repo-'));
  const file = path.join(dir, 'items.json');
  const errors: unknown[] = [];
  const logger = { error: (message: unknown) => errors.push(message) };
  const repo = new JsonRepository(file, schema, logger);

  return { dir, file, errors, repo };
}

test('menyimpan dan membaca kembali', async () => {
  const { repo } = await setup();

  await repo.save('1', value);

  assert.deepEqual(await repo.get('1'), value);
  assert.deepEqual(await repo.getAll(), [value]);
});

test('file rusak menghasilkan kosong dan log, bukan crash', async () => {
  const { file, errors, repo } = await setup();

  await writeFile(file, '{oops');

  assert.deepEqual(await repo.getAll(), []);
  assert.equal(errors.length, 1);
});

test('nilai tidak valid dilewati', async () => {
  const { file, errors, repo } = await setup();

  await writeFile(file, JSON.stringify({ a: { id: 1 } }));

  assert.deepEqual(await repo.getAll(), []);
  assert.equal(errors.length, 1);
});

test('tidak meninggalkan file .tmp', async () => {
  const { dir, repo } = await setup();

  await repo.save('1', value);

  const files = await readdir(dir);
  assert.equal(
    files.some((name) => name.endsWith('.tmp')),
    false,
  );
});

test('delete menghapus key dan file tidak ada menghasilkan kosong', async () => {
  const { repo } = await setup();

  await repo.save('1', value);
  await repo.delete('1');
  await repo.delete('tidak-ada');

  assert.equal(await repo.get('1'), null);
  assert.deepEqual(await repo.getAll(), []);
});

test('save bersamaan tidak saling menimpa', async () => {
  const { repo } = await setup();

  await Promise.all([
    repo.save('1', { id: '1', name: 'alpha' }),
    repo.save('2', { id: '2', name: 'beta' }),
    repo.save('3', { id: '3', name: 'gamma' }),
  ]);

  const items = await repo.getAll();

  assert.deepEqual(items.map((item) => item.id).sort(), ['1', '2', '3']);
});
