import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OpenCodeCliClient } from './OpenCodeCliClient';
import { RateLimitError } from './OpenAICompatibleClient';

const fixture = path.join(__dirname, 'test-fixtures', 'fake-opencode.cjs');

async function waitFor(predicate: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  throw new Error('timeout menunggu kondisi');
}

function createClient(mode: string): OpenCodeCliClient {
  return new OpenCodeCliClient({
    bin: process.execPath,
    binArgs: [fixture],
    proxyUrl: 'http://127.0.0.1:41987',
    env: { FAKE_OPENCODE_MODE: mode },
    timeoutMs: 10_000,
  });
}

const request = {
  model: 'opencode/deepseek-v4.1-flash-free#high',
  messages: [
    { role: 'system' as const, content: 'Kamu Pokowi.' },
    { role: 'user' as const, content: 'Halo Pokowi' },
  ],
  maxTokens: 100,
  temperature: 0.8,
};

test('returns assistant text from OpenCode JSONL output', async () => {
  const text = await createClient('ok').complete(request);

  assert.equal(text, 'Halo dari fake');
});

test('throws RateLimitError when OpenCode reports a free-limit event', async () => {
  await assert.rejects(createClient('limit').complete(request), (error: unknown) => {
    assert.ok(error instanceof RateLimitError);
    assert.equal(error.status, 429);
    return true;
  });
});

test('throws when OpenCode exits without any text', async () => {
  await assert.rejects(createClient('empty').complete(request), /tanpa teks/i);
});

test('runs the tool-free agent and scrubs secrets from the child env', async () => {
  const client = new OpenCodeCliClient({
    bin: process.execPath,
    binArgs: [fixture],
    agent: 'pokowi',
    env: { FAKE_OPENCODE_MODE: 'probe', DISCORD_TOKEN: 'rahasia', POKOWI_API_KEY: 'kunci' },
    timeoutMs: 10_000,
  });

  const probe = JSON.parse(await client.complete(request)) as {
    argv: string[];
    discord: string;
    pokowi: string;
    config: string;
  };

  assert.ok(probe.argv.includes('--agent'));
  assert.equal(probe.argv[probe.argv.indexOf('--agent') + 1], 'pokowi');
  assert.equal(probe.discord, 'unset');
  assert.equal(probe.pokowi, 'unset');

  // OPENCODE_CONFIG_CONTENT cannot disable MCP servers (the system config is
  // merged after it), so the child must not pretend otherwise. Tool blocking
  // comes from the agent definition, not from an env override.
  assert.equal(probe.config, 'unset');
});

test('deletes the OpenCode session after answering', async () => {
  const log = path.join(os.tmpdir(), `fake-opencode-delete-${process.pid}-${Date.now()}.log`);
  const client = new OpenCodeCliClient({
    bin: process.execPath,
    binArgs: [fixture],
    env: { FAKE_OPENCODE_MODE: 'ok', FAKE_OPENCODE_DELETE_LOG: log },
    timeoutMs: 10_000,
  });

  try {
    await client.complete(request);
    await waitFor(() => fs.existsSync(log));

    assert.match(fs.readFileSync(log, 'utf8'), /session delete ses_fake123/);
  } finally {
    fs.rmSync(log, { force: true });
  }
});
