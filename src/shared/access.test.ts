import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasStaffRole,
  isInCategory,
  staffCommandDenial,
  staffRoleDenial,
  STAFF_CHANNEL_DENIED_MESSAGE,
  STAFF_DENIED_MESSAGE,
} from './access';

test('menerima hanya role yang diizinkan', () => {
  assert.equal(hasStaffRole(['1', '1520346967874473995'], '1520346967874473995'), true);
  assert.equal(hasStaffRole(['1'], '1520346967874473995'), false);
  assert.equal(hasStaffRole([], '1520346967874473995'), false);
});

test('pesan penolakan menyebut staff', () => {
  assert.match(STAFF_DENIED_MESSAGE, /staff/i);
});

test('mengenali channel berdasarkan kategori induk', () => {
  assert.equal(isInCategory({ parentId: 'staff' }, 'staff'), true);
  assert.equal(isInCategory({ parentId: 'general' }, 'staff'), false);
  assert.equal(isInCategory(null, 'staff'), false);
});

test('thread di dalam kategori staff tetap diizinkan', () => {
  assert.equal(
    isInCategory({ parentId: 'thread-parent', parent: { parentId: 'staff' } }, 'staff'),
    true,
  );
});

test('staff command ditolak di luar kategori staff', () => {
  assert.equal(staffCommandDenial(['staff'], { parentId: 'staff' }, 'staff', 'staff'), null);
  assert.equal(
    staffCommandDenial(['staff'], { parentId: 'general' }, 'staff', 'staff'),
    STAFF_CHANNEL_DENIED_MESSAGE,
  );
  assert.equal(
    staffCommandDenial(['member'], { parentId: 'staff' }, 'staff', 'staff'),
    STAFF_DENIED_MESSAGE,
  );
});

test('pesan penolakan channel menyebut kategori staff', () => {
  assert.match(STAFF_CHANNEL_DENIED_MESSAGE, /kategori staff/i);
});

test('staff role tanpa batas kategori tetap butuh role staff', () => {
  assert.equal(staffRoleDenial(['staff'], 'staff'), null);
  assert.equal(staffRoleDenial(['member'], 'staff'), STAFF_DENIED_MESSAGE);
  assert.equal(staffRoleDenial([], 'staff'), STAFF_DENIED_MESSAGE);
});
