import assert from 'node:assert/strict';
import test from 'node:test';
import { colors } from '../../shared/theme';
import { buildPingEmbed } from './ping.embed';

test('embed ping memuat round-trip dan websocket', () => {
  const json = buildPingEmbed(123, 45).toJSON();
  const fields = json.fields ?? [];

  assert.equal(json.color, colors.success);
  assert.deepEqual(
    fields.map((field) => [field.name, field.value]),
    [
      ['Round-trip', '123 ms'],
      ['WebSocket', '45 ms'],
    ],
  );
});
