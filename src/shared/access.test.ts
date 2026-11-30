import assert from 'node:assert/strict';
import test from 'node:test';
import { hasStaffRole, STAFF_DENIED_MESSAGE } from './access';

test('menerima hanya role Majesty', () => {
  assert.equal(hasStaffRole(['1', '1520346967874473995'], '1520346967874473995'), true);
  assert.equal(hasStaffRole(['1'], '1520346967874473995'), false);
  assert.equal(hasStaffRole([], '1520346967874473995'), false);
});

test('pesan penolakan menyebut role Majesty', () => {
  assert.match(STAFF_DENIED_MESSAGE, /Majesty/);
});
