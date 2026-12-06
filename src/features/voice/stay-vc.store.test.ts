import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { StayVcStore } from './stay-vc.store';

function setup() {
  const dir = mkdtempSync(path.join(tmpdir(), 'stay-vc-store-'));
  const file = path.join(dir, 'stay-vc.json');

  return {
    file,
    store: new StayVcStore(file),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('store mengembalikan null kalau file belum ada', () => {
  const { store, cleanup } = setup();

  try {
    assert.equal(store.read(), null);
  } finally {
    cleanup();
  }
});

test('store menyimpan dan membaca state', () => {
  const { store, cleanup } = setup();

  try {
    const state = {
      guildId: '1400099555391045715',
      channelId: '1520347100196507658',
      joinedAt: 1_795_000_000_000,
    };

    store.write(state);
    assert.deepEqual(store.read(), state);
  } finally {
    cleanup();
  }
});

test('store clear menghapus state', () => {
  const { store, cleanup } = setup();

  try {
    store.write({
      guildId: '1400099555391045715',
      channelId: '1520347100196507658',
      joinedAt: 1_795_000_000_000,
    });
    store.clear();
    assert.equal(store.read(), null);
  } finally {
    cleanup();
  }
});

test('store mengabaikan json rusak dan shape yang tidak valid', () => {
  const { file, store, cleanup } = setup();

  try {
    writeFileSync(file, '{rusak', 'utf8');
    assert.equal(store.read(), null);

    writeFileSync(file, JSON.stringify({ channelId: 'bukan-id', joinedAt: -1 }), 'utf8');
    assert.equal(store.read(), null);
  } finally {
    cleanup();
  }
});
