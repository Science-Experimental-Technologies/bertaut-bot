/* global Request */
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.mjs';

test('worker exposes scheduled and fetch handlers', () => {
  assert.equal(typeof worker.scheduled, 'function');
  assert.equal(typeof worker.fetch, 'function');
});

test('status endpoint is hidden without a token', async () => {
  const response = await worker.fetch(new Request('https://example.com/status'), {});

  assert.equal(response.status, 404);
});

test('status endpoint rejects a wrong token', async () => {
  const response = await worker.fetch(new Request('https://example.com/status'), {
    STATUS_TOKEN: 'expected',
  });

  assert.equal(response.status, 401);
});
