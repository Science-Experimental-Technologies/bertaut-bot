import assert from 'node:assert/strict';
import test from 'node:test';
import { formatElapsed, parseVoiceChannelId } from './stay-vc.command';

test('parseVoiceChannelId menerima ID mentah dan mention', () => {
  assert.equal(parseVoiceChannelId('1520347100196507658'), '1520347100196507658');
  assert.equal(parseVoiceChannelId('<#1520347100196507658>'), '1520347100196507658');
  assert.equal(parseVoiceChannelId('  <#1520347100196507658>  '), '1520347100196507658');
});

test('parseVoiceChannelId menolak input yang bukan satu ID valid', () => {
  assert.equal(parseVoiceChannelId(''), null);
  assert.equal(parseVoiceChannelId('vc #1'), null);
  assert.equal(parseVoiceChannelId('123'), null);
  assert.equal(parseVoiceChannelId('<#123>'), null);
  assert.equal(parseVoiceChannelId('<#1520347100196507658> <#1520347106668183602>'), null);
});

test('formatElapsed menampilkan jam, menit, detik', () => {
  assert.equal(formatElapsed(0), '00:00:00');
  assert.equal(formatElapsed(26_000), '00:00:26');
  assert.equal(formatElapsed(33 * 3_600_000 + 28 * 60_000 + 26_000), '33:28:26');
});
