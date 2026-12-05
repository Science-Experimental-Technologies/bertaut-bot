import assert from 'node:assert/strict';
import test from 'node:test';
import { Cooldown, matchesPrefix, matchesTrigger, truncateForDiscord } from './bertaut.logic';

test('trigger teks hanya cocok di awal dan case-insensitive', () => {
  assert.equal(matchesTrigger('bertaut halo', 'Bertaut', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('halo bertaut', 'Bertaut', 'bot-1'), null);
  assert.equal(matchesPrefix('bertaut halo', 'Bertaut'), 'halo');
});

test('trigger mention hanya cocok di awal', () => {
  assert.equal(matchesTrigger('<@bot-1> halo', 'Bertaut', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('<@!bot-1> halo', 'Bertaut', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('<@bot-1>halo', 'Bertaut', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('halo <@bot-1>', 'Bertaut', 'bot-1'), null);
});

test('trigger @Bertaut hanya cocok di awal', () => {
  assert.equal(matchesTrigger('@bertaut halo', 'Bertaut', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('halo @bertaut', 'Bertaut', 'bot-1'), null);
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
