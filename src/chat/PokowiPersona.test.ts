import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { POKOWI_SYSTEM_PROMPT } from './PokowiChatService';

const agentPath = path.resolve(process.cwd(), 'deploy/opencode/agent/pokowi.md');

const VOICE_MARKERS = ['wkwk', '😭', '💀', 'gw', 'lu', 'slang', 'emoji'];

test('system prompt carries the gen-z voice markers', () => {
  const prompt = POKOWI_SYSTEM_PROMPT.toLowerCase();

  for (const marker of VOICE_MARKERS) {
    assert.ok(prompt.includes(marker.toLowerCase()), `system prompt missing "${marker}"`);
  }
});

test('agent prompt carries the same gen-z voice markers', () => {
  const agent = readFileSync(agentPath, 'utf8').toLowerCase();

  for (const marker of VOICE_MARKERS) {
    assert.ok(agent.includes(marker.toLowerCase()), `agent prompt missing "${marker}"`);
  }
});

test('system prompt stays small enough for per-message use', () => {
  assert.ok(
    POKOWI_SYSTEM_PROMPT.length < 6_000,
    `system prompt too long: ${POKOWI_SYSTEM_PROMPT.length} chars`,
  );
});

test('agent prompt keeps every tool disabled', () => {
  const agent = readFileSync(agentPath, 'utf8');

  assert.match(agent, /^---[\s\S]*mode: primary[\s\S]*---/);
  assert.match(agent, /"\*": false/);
});
