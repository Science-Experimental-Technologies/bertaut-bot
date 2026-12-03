import assert from 'node:assert/strict';
import test from 'node:test';
import { ActivityType, GatewayIntentBits, IntentsBitField } from 'discord.js';
import { BotConfig } from './config/BotConfig';
import { buildClientOptions, defaultGuildIds } from './client';

const config = new BotConfig({
  DISCORD_TOKEN: 'test-token',
  CLIENT_ID: 'test-client',
});

test('intents mencakup guild, member, pesan, dan isi pesan', () => {
  const options = buildClientOptions(config);
  const intents = new IntentsBitField(options.intents);

  for (const intent of [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ]) {
    assert.ok(intents.has(intent));
  }
});

test('tidak memakai prefix teks dan menyalakan logger', () => {
  const options = buildClientOptions(config);

  assert.equal(options.defaultPrefix, undefined);
  assert.ok(options.logger);
});

test('memindai pieces dari direktori sumber, bukan dist', () => {
  const options = buildClientOptions(config);

  assert.equal(options.baseUserDirectory, __dirname);
});

test('mendaftarkan command hanya ke guild produksi', () => {
  assert.deepEqual(defaultGuildIds(config), [config.guildId]);
});

test('presence dikirim sebagai dnd dengan activity NEXORA', () => {
  const options = buildClientOptions(config);

  assert.equal(options.presence?.status, 'dnd');
  assert.equal(options.presence?.activities?.[0]?.name, 'NEXORA OFFICIAL STORE');
  assert.equal(options.presence?.activities?.[0]?.type, ActivityType.Watching);
});

test('listener error bawaan Sapphire tetap aktif', () => {
  const options = buildClientOptions(config);

  assert.notEqual(options.loadDefaultErrorListeners, false);
});
