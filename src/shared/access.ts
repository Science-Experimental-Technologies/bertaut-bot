export const STAFF_DENIED_MESSAGE = '🔒 Command ini cuma buat staff yang berlaku.';

export function hasStaffRole(roleIds: Iterable<string>, commandRoleId: string): boolean {
  for (const roleId of roleIds) {
    if (roleId === commandRoleId) {
      return true;
    }
  }

  return false;
}
