import assert from 'node:assert/strict';
import test from 'node:test';
import { Cooldown, matchesPrefix, truncateForDiscord } from './pokowi.logic';

test('prefix hanya cocok di awal dan case-insensitive', () => {
  assert.equal(matchesPrefix('pokowi halo', 'Pokowi'), 'halo');
  assert.equal(matchesPrefix('halo pokowi', 'Pokowi'), null);
});

test('potong 1900 karakter menyisakan elipsis', () => {
  assert.equal(truncateForDiscord('x'.repeat(2000)).length, 1900);
  assert.ok(truncateForDiscord('x'.repeat(2000)).endsWith('…'));
});

test('cooldown menolak panggilan kedua', () => {
  const cooldown = new Cooldown(10_000);
  assert.equal(cooldown.take('u', 0), true);
  assert.equal(cooldown.take('u', 1), false);
  assert.equal(cooldown.take('u', 10_000), true);
});
