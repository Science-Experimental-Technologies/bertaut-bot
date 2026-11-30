import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PanelStateStore } from './panel.state';

function tempFile(name: string): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'panel-state-')), name);
}

test('set lalu get mengembalikan nilai yang sama', () => {
  const store = new PanelStateStore(tempFile('ticket-panel.json'));

  store.set({ channelId: 'c1', messageId: 'm1' });

  assert.deepEqual(store.get(), { channelId: 'c1', messageId: 'm1' });
});

test('file JSON rusak menghasilkan null dan error ke logger', () => {
  const file = tempFile('ticket-panel.json');
  fs.writeFileSync(file, '{ rusak', 'utf8');
  const errors: string[] = [];
  const store = new PanelStateStore(file, { error: (message) => errors.push(message) });

  assert.equal(store.get(), null);
  assert.equal(errors.length, 1);
});
