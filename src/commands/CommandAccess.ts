import {
  ApplicationCommandPermissionType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';

export const COMMAND_ROLE_NAME = 'Bertaut';

export interface CommandRoleMember {
  roles: {
    cache: {
      has(roleId: string): boolean;
    };
  };
}

export interface CommandPermissionEntry {
  id: string;
  permissions: Array<{
    id: string;
    type: ApplicationCommandPermissionType;
    permission: boolean;
  }>;
}

export function staffOnly(builder: SlashCommandBuilder): SlashCommandBuilder {
  return builder.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
}

export function hasCommandRole(
  member: CommandRoleMember | null | undefined,
  roleId: string,
): boolean {
  return Boolean(member?.roles?.cache?.has(roleId));
}

export function buildCommandPermissions(
  commandIds: string[],
  everyoneRoleId: string,
  roleId: string,
): CommandPermissionEntry[] {
  return commandIds.map((id) => ({
    id,
    permissions: [
      {
        id: everyoneRoleId,
        type: ApplicationCommandPermissionType.Role,
        permission: false,
      },
      {
        id: roleId,
        type: ApplicationCommandPermissionType.Role,
        permission: true,
      },
    ],
  }));
}
