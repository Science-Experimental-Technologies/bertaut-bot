import { APIEmbedField, ButtonInteraction, MessageFlags } from 'discord.js';

export interface VerificationServiceConfig {
  verifyRoleId: string;
  tamuRoleId: string;
  generalChannelId: string;
}

export interface VerificationLogger {
  log(title: string, description: string, fields?: APIEmbedField[]): Promise<void>;
}

export interface VerificationServiceDeps {
  config: VerificationServiceConfig;
  logger: VerificationLogger;
}

export function resolveVerificationRoles(
  roleIds: Iterable<string>,
  verifyRoleId: string,
  tamuRoleId: string,
): { add: string[]; remove: string[] } {
  const roles = new Set(roleIds);
  const add = roles.has(verifyRoleId) ? [] : [verifyRoleId];
  const remove = roles.has(tamuRoleId) ? [tamuRoleId] : [];

  return { add, remove };
}

export class VerificationService {
  constructor(private readonly deps: VerificationServiceDeps) {}

  async handle(interaction: ButtonInteraction): Promise<void> {
    const { config, logger } = this.deps;

    if (!interaction.guild) {
      await interaction.reply({
        content: '❌ Verifikasi hanya bisa dilakukan di server.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);

    if (!member) {
      await interaction.editReply({ content: '❌ Member tidak ditemukan. Coba lagi.' });
      return;
    }

    if (member.roles.cache.has(config.verifyRoleId)) {
      await interaction.editReply({
        content: `✅ Kamu sudah terverifikasi. Role <@&${config.verifyRoleId}> sudah ada di akunmu.`,
      });
      return;
    }

    const { add, remove } = resolveVerificationRoles(
      member.roles.cache.keys(),
      config.verifyRoleId,
      config.tamuRoleId,
    );

    try {
      if (add.length > 0) {
        await member.roles.add(add, 'Verification via BERTAUT bot');
      }

      if (remove.length > 0) {
        await member.roles.remove(remove, 'Verification via BERTAUT bot').catch(() => {});
      }

      await interaction.editReply({
        content: `✅ Verifikasi berhasil. Role <@&${config.verifyRoleId}> sudah diberikan. Silakan mulai di <#${config.generalChannelId}>.`,
      });

      await logger.log('✅ Verifikasi baru', `<@${member.id}> terverifikasi.`, [
        { name: 'Member', value: member.user.tag, inline: true },
        { name: 'Role', value: `<@&${config.verifyRoleId}>`, inline: true },
      ]);
    } catch (error) {
      await logger
        .log('⚠️ Verifikasi gagal', `<@${member.id}> gagal diverifikasi.`, [
          {
            name: 'Error',
            value:
              error instanceof Error ? error.message.slice(0, 1000) : String(error).slice(0, 1000),
          },
        ])
        .catch(() => {});

      await interaction.editReply({
        content: '❌ Verifikasi gagal. Coba lagi atau buka ticket di channel support.',
      });
    }
  }
}
