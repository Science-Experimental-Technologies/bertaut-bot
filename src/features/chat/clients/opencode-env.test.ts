import assert from 'node:assert/strict';
import test from 'node:test';
import { pickChildEnv } from './opencode-env';

test('meneruskan hanya env yang diizinkan', () => {
  const env = pickChildEnv({
    PATH: '/bin',
    HOME: '/home/x',
    DISCORD_TOKEN: 't',
    INSTABOX_API_KEY: 'k',
    SSH_AUTH_SOCK: '/s',
  });

  assert.deepEqual(env, { PATH: '/bin', HOME: '/home/x' });
});

test('melewati nilai kosong dan undefined', () => {
  const env = pickChildEnv({ PATH: '/bin', HOME: '', LANG: undefined });

  assert.deepEqual(env, { PATH: '/bin' });
});
