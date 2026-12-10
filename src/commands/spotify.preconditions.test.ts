import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const COMMANDS_DIR = join(process.cwd(), 'src', 'commands');

function readCommand(file: string): string {
  return readFileSync(join(COMMANDS_DIR, file), 'utf8');
}

test('command staff tetap dibatasi kategori Staff', () => {
  for (const file of ['chatbot-status.ts', 'info.ts', 'stay-vc.ts', 'ticket-panel.ts']) {
    assert.match(readCommand(file), /preconditions: \['StaffOnly'\]/, file);
  }
});

test('spotify tidak dibatasi kategori Staff tapi tetap butuh role staff', () => {
  const source = readCommand('spotify.ts');

  assert.match(source, /preconditions: \['StaffRoleOnly'\]/);
  assert.doesNotMatch(source, /'StaffOnly'/);
});
