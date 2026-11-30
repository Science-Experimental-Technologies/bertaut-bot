import assert from 'node:assert/strict';
import test from 'node:test';
import { colors } from '../../shared/theme';
import { buildServerInfoEmbed, GuildInfo } from './server-info.embed';

const info: GuildInfo = {
  name: 'BERTAUT',
  ownerId: '123',
  memberCount: 55,
  roleCount: 9,
  channelCount: 12,
  createdAt: new Date('2025-01-01T00:00:00Z'),
  iconUrl: 'https://example.test/icon.png',
};

test('embed server-info memuat data guild', () => {
  const json = buildServerInfoEmbed(info).toJSON();
  const names = (json.fields ?? []).map((field) => field.name);

  assert.equal(json.title, '📊 BERTAUT');
  assert.equal(json.color, colors.primary);
  for (const name of ['Owner', 'Members', 'Roles', 'Channels', 'Created']) {
    assert.ok(names.includes(name), `field ${name} hilang`);
  }
  assert.match(json.thumbnail?.url ?? '', /icon\.png/);
});

test('guild tanpa icon tidak memasang thumbnail', () => {
  const json = buildServerInfoEmbed({ ...info, iconUrl: null }).toJSON();

  assert.equal(json.thumbnail, undefined);
});
