import assert from 'node:assert/strict';
import test from 'node:test';
import { ButtonStyle } from 'discord.js';
import { button, row } from './components.kit';

test('button memakai custom id dan label yang diberikan', () => {
  const built = button({ id: 'ticket_open', label: 'Buka', style: ButtonStyle.Primary }).toJSON();

  assert.equal(built.custom_id, 'ticket_open');
  assert.equal(built.label, 'Buka');
  assert.equal(built.style, ButtonStyle.Primary);
});

test('row membungkus komponen menjadi satu baris', () => {
  const built = row(
    button({ id: 'ticket_close_confirm', label: 'Ya', style: ButtonStyle.Danger }),
    button({ id: 'ticket_close_cancel', label: 'Tidak', style: ButtonStyle.Secondary }),
  ).toJSON();

  assert.equal(built.components.length, 2);
  assert.equal(built.components[0]?.custom_id, 'ticket_close_confirm');
  assert.equal(built.components[1]?.custom_id, 'ticket_close_cancel');
});
