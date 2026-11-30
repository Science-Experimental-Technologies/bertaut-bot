import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveVerificationRoles } from './verification.service';

test('sudah terverifikasi tidak menambah role lagi', () => {
  assert.deepEqual(resolveVerificationRoles(['verify'], 'verify', 'tamu'), {
    add: [],
    remove: [],
  });
});

test('tamu dicabut saat verifikasi', () => {
  assert.deepEqual(resolveVerificationRoles(['tamu'], 'verify', 'tamu'), {
    add: ['verify'],
    remove: ['tamu'],
  });
});

test('tanpa tamu hanya menambah role verifikasi', () => {
  assert.deepEqual(resolveVerificationRoles([], 'verify', 'tamu'), {
    add: ['verify'],
    remove: [],
  });
});
