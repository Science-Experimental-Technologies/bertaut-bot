import {
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { button, row } from '../../shared/components.kit';
import { ids } from '../../shared/ids';
import { colors } from '../../shared/theme';

export class VerificationViews {
  constructor(private readonly supportChannelId: string) {}

  panel(): ContainerBuilder {
    return new ContainerBuilder()
      .setAccentColor(colors.success)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            '**Selamat datang di BERTAUT!**',
            '',
            'Klik tombol di bawah untuk mendapatkan role **Anggota** dan membuka akses ke channel komunitas.',
            '',
            '• Satu klik, langsung terverifikasi.',
            '• Role Anggota membuka akses channel publik.',
            `• Kalau ada kendala, buka ticket di <#${this.supportChannelId}>.`,
          ].join('\n'),
        ),
      )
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
