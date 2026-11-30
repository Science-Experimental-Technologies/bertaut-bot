import assert from 'node:assert/strict';
import test from 'node:test';
import { embed, fieldsEmbed } from './embed.kit';
import { FOOTER } from './theme';

test('embed success memakai warna success, footer, dan timestamp', () => {
  const json = embed('success', 'Judul').toJSON();

  assert.equal(json.color, 0x57f287);
  assert.equal(json.title, 'Judul');
  assert.equal(json.footer?.text, FOOTER);
  assert.ok(json.timestamp);
});

test('fieldsEmbed mempertahankan urutan field', () => {
  const json = fieldsEmbed('primary', 'Panel', [
    { name: 'Satu', value: '1', inline: true },
    { name: 'Dua', value: '2', inline: false },
  ]).toJSON();

  assert.deepEqual(
    json.fields?.map((field) => field.name),
    ['Satu', 'Dua'],
  );
  assert.equal(json.color, 0x5865f2);
});
