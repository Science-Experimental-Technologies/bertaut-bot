import assert from 'node:assert/strict';
import test from 'node:test';
import { LogLevel } from '@sapphire/framework';
import { resolveLogLevel } from './logger';

test('resolveLogLevel memetakan nama level', () => {
  assert.equal(resolveLogLevel('debug'), LogLevel.Debug);
  assert.equal(resolveLogLevel('warn'), LogLevel.Warn);
  assert.equal(resolveLogLevel('error'), LogLevel.Error);
});

test('resolveLogLevel memakai Info untuk nilai kosong atau asing', () => {
  assert.equal(resolveLogLevel(undefined), LogLevel.Info);
  assert.equal(resolveLogLevel(''), LogLevel.Info);
  assert.equal(resolveLogLevel('verbose-ish'), LogLevel.Info);
});
