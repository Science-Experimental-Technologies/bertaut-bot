import assert from 'node:assert/strict';
import test from 'node:test';
import { ids } from './ids';

test('ids mempertahankan custom id yang sudah dipakai panel lama', () => {
  assert.equal(ids.ticketOpen, 'ticket_open');
  assert.equal(ids.verifyStart, 'verify_start');
  assert.equal(ids.ticketClose, 'ticket_close');
  assert.equal(ids.ticketCloseConfirm, 'ticket_close_confirm');
  assert.equal(ids.ticketCloseCancel, 'ticket_close_cancel');
});
