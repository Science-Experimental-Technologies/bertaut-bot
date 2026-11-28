import { ButtonInteraction, MessageFlags } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { StaffLogger } from './StaffLogger';

export class VerificationService {
  constructor(
    private readonly config: BotConfig,
    private readonly logger: StaffLogger,
  ) {}

  async handle(interaction: ButtonInteraction): Promise<void> {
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

    if (member.roles.cache.has(this.config.verifyRoleId)) {
      await interaction.editReply({
        content: `✅ Kamu sudah terverifikasi. Role <@&${this.config.verifyRoleId}> sudah ada di akunmu.`,
      });
      return;
    }

    const hadTamu = member.roles.cache.has(this.config.tamuRoleId);

    try {
      await member.roles.add(this.config.verifyRoleId, 'Verification via BERTAUT bot');

      if (hadTamu) {
        await member.roles.remove(this.config.tamuRoleId, 'Verification via BERTAUT bot').catch(() => {});
      }

      await interaction.editReply({
        content: `✅ Verifikasi berhasil. Role <@&${this.config.verifyRoleId}> sudah diberikan. Silakan mulai di <#${this.config.generalChannelId}>.`,
      });

      await this.logger.log(
        '✅ Verifikasi baru',
        `<@${member.id}> terverifikasi.`,
        [
          { name: 'Member', value: member.user.tag, inline: true },
          { name: 'Role', value: `<@&${this.config.verifyRoleId}>`, inline: true },
        ],
      );
    } catch (error) {
      console.error('Verification failed:', error);
      await interaction.editReply({
        content: '❌ Verifikasi gagal. Coba lagi atau buka ticket di channel support.',
      });
    }
  }
}
