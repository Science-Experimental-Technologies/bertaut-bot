export interface RoleHolder {
  roles?: unknown;
}

export function memberRoleIds(member: unknown): string[] {
  if (!member || typeof member !== 'object') {
    return [];
  }

  const roles = (member as RoleHolder).roles;

  if (!roles) {
    return [];
  }

  if (typeof roles === 'object' && 'cache' in roles) {
    return [...(roles as { cache: Map<string, unknown> }).cache.keys()];
  }

  if (Array.isArray(roles)) {
    return roles.filter((role): role is string => typeof role === 'string');
  }

  return [];
}
