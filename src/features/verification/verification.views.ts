import {
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type Guild,
} from 'discord.js';
import { button, row } from '../../shared/components.kit';
import { ids } from '../../shared/ids';
import { colors } from '../../shared/theme';

export class VerificationViews {
  constructor(private readonly supportChannelId: string) {}

  panel(guild: Guild): ContainerBuilder {
    const text = new TextDisplayBuilder().setContent(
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
    const icon = guild.iconURL({ size: 256 });
    const container = new ContainerBuilder().setAccentColor(colors.success);

    if (icon) {
      container.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(text)
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)),
      );
    } else {
      container.addTextDisplayComponents(text);
    }

    return container
      .addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Large),
      )
      .addActionRowComponents(this.row());
  }

  row() {
    return row(
      button({
        id: ids.verifyStart,
        label: 'Verifikasi',
        emoji: '✅',
        style: ButtonStyle.Success,
      }),
    );
  }
}
