import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { parsePlaySongButton } from '../listeners/play-song-buttons';

const COMMANDS_DIR = join(process.cwd(), 'src', 'commands');

function readCommand(file: string): string {
  return readFileSync(join(COMMANDS_DIR, file), 'utf8');
}

test('command staff tetap dibatasi kategori Staff', () => {
  for (const file of ['chatbot-status.ts', 'info.ts', 'stay-vc.ts', 'ticket-panel.ts']) {
    assert.match(readCommand(file), /preconditions: \['StaffOnly'\]/, file);
  }
});

test('play-song terbuka untuk semua member', () => {
  const source = readCommand('play-song.ts');

  assert.match(source, /name: 'play-song'/);
  assert.doesNotMatch(source, /preconditions:/);
  assert.doesNotMatch(source, /setDefaultMemberPermissions/);
  assert.doesNotMatch(source, /Ephemeral/);
  assert.match(source, /MessageFlags.IsComponentsV2/);
});

test('play-song membalas publik dengan tombol kontrol di dalam container', () => {
  const source = readCommand('play-song.ts');

  assert.match(source, /buildPlaybackContainer/);
  assert.match(source, /interaction\.reply\(/);
});

test('parsePlaySongButton hanya menerima tombol milik play-song', () => {
  assert.equal(parsePlaySongButton('playsong:toggle'), 'toggle');
  assert.equal(parsePlaySongButton('playsong:skip'), 'next');
  assert.equal(parsePlaySongButton('playsong:prev'), 'prev');
  assert.equal(parsePlaySongButton('playsong:like'), 'like');
  assert.equal(parsePlaySongButton('playsong:stop'), 'stop');
  assert.equal(parsePlaySongButton('playsong:lain'), null);
  assert.equal(parsePlaySongButton('ticket:close'), null);
});
