import { ButtonStyle, type Guild } from 'discord.js';
import { button, row } from '../../shared/components.kit';
import { embed } from '../../shared/embed.kit';
import { ids } from '../../shared/ids';

export class VerificationViews {
  constructor(private readonly supportChannelId: string) {}

  panel(guild: Guild) {
    const icon = guild.iconURL({ size: 256 });
    const embed_ = embed(
      'success',
      '✅ Verifikasi BERTAUT',
      [
        '**Selamat datang di BERTAUT!**',
        '',
        'Klik tombol di bawah untuk mendapatkan role **Anggota** dan membuka akses ke channel komunitas.',
        '',
        '• Satu klik, langsung terverifikasi.',
        '• Role Anggota membuka akses channel publik.',
        `• Kalau ada kendala, buka ticket di <#${this.supportChannelId}>.`,
      ].join('\n'),
    );

    if (icon) {
      embed_.setThumbnail(icon);
    }

    return embed_;
  }

  row() {
    return row(
      button({ id: ids.verifyStart, label: 'Verifikasi', emoji: '✅', style: ButtonStyle.Success }),
    );
  }
}
