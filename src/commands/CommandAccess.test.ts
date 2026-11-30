import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ApplicationCommandPermissionType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { buildCommandPermissions, hasCommandRole, staffOnly } from './CommandAccess';

const BERTAUT_ROLE_ID = '1520346967874473995';
const EVERYONE_ROLE_ID = '1400099555391045715';

function memberWith(roleIds: string[]) {
  return {
    roles: {
      cache: new Map(roleIds.map((id) => [id, { id }])),
    },
  };
}

test('allows a member that carries the Bertaut role', () => {
  assert.equal(hasCommandRole(memberWith([BERTAUT_ROLE_ID]), BERTAUT_ROLE_ID), true);
});

test('rejects a member without the Bertaut role', () => {
  assert.equal(hasCommandRole(memberWith(['1520346871787425792']), BERTAUT_ROLE_ID), false);
});

test('rejects when the interaction has no guild member', () => {
  assert.equal(hasCommandRole(null, BERTAUT_ROLE_ID), false);
  assert.equal(hasCommandRole(undefined, BERTAUT_ROLE_ID), false);
});

test('hides commands from @everyone and grants them to the Bertaut role', () => {
  const permissions = buildCommandPermissions(
    ['cmd-1', 'cmd-2'],
    EVERYONE_ROLE_ID,
    BERTAUT_ROLE_ID,
  );

  assert.equal(permissions.length, 2);
  assert.deepEqual(permissions[0], {
    id: 'cmd-1',
    permissions: [
      {
        id: EVERYONE_ROLE_ID,
        type: ApplicationCommandPermissionType.Role,
        permission: false,
      },
      {
        id: BERTAUT_ROLE_ID,
        type: ApplicationCommandPermissionType.Role,
        permission: true,
      },
    ],
  });
  assert.equal(permissions[1].id, 'cmd-2');
});

test('staff-only commands are visible to administrators only', () => {
  const builder = staffOnly(
    new SlashCommandBuilder().setName('demo').setDescription('Demo command'),
  );

  assert.equal(
    builder.toJSON().default_member_permissions,
    String(PermissionFlagsBits.Administrator),
  );
});
