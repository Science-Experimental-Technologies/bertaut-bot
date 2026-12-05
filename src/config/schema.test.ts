import assert from 'node:assert/strict';
import test from 'node:test';
import { ConfigError, parseEnv } from './schema';

test('menolak env tanpa token tanpa mencetak nilainya', () => {
  assert.throws(
    () =>
      parseEnv({
        CLIENT_ID: '1',
        GUILD_ID: '2',
        DISCORD_TOKEN: '',
        BERTAUT_API_KEY: 'super-secret-token',
      }),
    (error: unknown) => {
      assert.ok(error instanceof ConfigError);
      assert.match(error.issues.join(' '), /DISCORD_TOKEN/);
      assert.doesNotMatch(error.message, /super-secret-token/);
      return true;
    },
  );
});

test('mengisi default dan melakukan coerce angka', () => {
  const config = parseEnv({
    DISCORD_TOKEN: 't',
    CLIENT_ID: '1',
    GUILD_ID: '2',
    BERTAUT_COOLDOWN_MS: '5000',
  });

  assert.equal(config.bertautCooldownMs, 5000);
  assert.equal(config.commandRoleId, '1520346967874473995');
  assert.equal(config.commandCategoryId, '1543501888622829649');
  assert.deepEqual(config.staffRoleIds, ['1520346966125711390']);
});

test('angka tidak valid dilaporkan sebagai issue', () => {
  let caught: unknown;

  try {
    parseEnv({
      DISCORD_TOKEN: 't',
      CLIENT_ID: '1',
      GUILD_ID: '2',
      BERTAUT_COOLDOWN_MS: 'abc',
    });
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof ConfigError);
  assert.match(caught.issues.join(' '), /BERTAUT_COOLDOWN_MS/);
});
