import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Guild,
} from 'discord.js';

export class VerificationViews {
  constructor(private readonly supportChannelId: string) {}

  panel(guild: Guild): EmbedBuilder {
    return new EmbedBuilder()
      .setColor(0x2ecc71)
      .setTitle('✅ Verifikasi BERTAUT')
      .setDescription(
        [
          '**Selamat datang di BERTAUT!**',
          '',
          'Klik tombol di bawah untuk mendapatkan role **Anggota** dan membuka akses ke channel komunitas.',
          '',
          '• Satu klik, langsung terverifikasi.',
          '• Role Anggota membuka akses channel publik.',
          `• Kalau ada kendala, buka ticket di <#${this.supportChannelId}>.`,
        ].join('\n'),
      )
      .setThumbnail(guild.iconURL({ size: 256 }))
      .setFooter({ text: 'BERTAUT Verification' })
      .setTimestamp();
  }

  row(): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('verify_start')
        .setLabel('Verifikasi')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success),
    );
  }
}
