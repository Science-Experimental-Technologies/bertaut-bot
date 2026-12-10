export const STAFF_DENIED_MESSAGE = '🔒 Command ini cuma buat staff yang berlaku.';

export const STAFF_CHANNEL_DENIED_MESSAGE = '🔒 Command staff cuma bisa dipakai di kategori Staff.';

export interface CategoryScopedChannel {
  parentId?: string | null;
  parent?: { parentId?: string | null } | null;
}

export function hasStaffRole(roleIds: Iterable<string>, commandRoleId: string): boolean {
  for (const roleId of roleIds) {
    if (roleId === commandRoleId) {
      return true;
    }
  }

  return false;
}

export function isInCategory(channel: unknown, categoryId: string): boolean {
  if (!categoryId || !channel || typeof channel !== 'object') {
    return false;
  }

  const scoped = channel as CategoryScopedChannel;
  const parentId = scoped.parent?.parentId ?? scoped.parentId ?? null;

  return parentId === categoryId;
}

export function staffRoleDenial(
  roleIds: Iterable<string>,
  commandRoleId: string,
): string | null {
  if (!hasStaffRole(roleIds, commandRoleId)) {
    return STAFF_DENIED_MESSAGE;
  }

  return null;
}

export function staffCommandDenial(
  roleIds: Iterable<string>,
  channel: unknown,
  commandRoleId: string,
  commandCategoryId: string,
): string | null {
  const roleDenial = staffRoleDenial(roleIds, commandRoleId);

  if (roleDenial) {
    return roleDenial;
  }

  if (!isInCategory(channel, commandCategoryId)) {
    return STAFF_CHANNEL_DENIED_MESSAGE;
  }

  return null;
}
