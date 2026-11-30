import assert from 'node:assert/strict';
import test from 'node:test';
import { ids } from '../shared/ids';
import { handlerFor } from './interaction-registry';

test('setiap custom id dikenal memetakan ke dirinya sendiri', () => {
  for (const id of Object.values(ids)) {
    assert.equal(handlerFor(id), id);
  }
});

test('custom id asing tidak ditangani', () => {
  assert.equal(handlerFor('ticket_unknown'), null);
  assert.equal(handlerFor(''), null);
});
