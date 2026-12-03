import {
  ActionRowBuilder,
  ButtonBuilder,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  ButtonStyle,
  type Guild,
  type GuildMember,
} from 'discord.js';
import { button, row } from '../../shared/components.kit';
import { embed } from '../../shared/embed.kit';
import { ids } from '../../shared/ids';
import { colors } from '../../shared/theme';

export class TicketViews {
  panel(guild: Guild): ContainerBuilder {
    const text = new TextDisplayBuilder().setContent(
      [
        '## NEXORA Support',
        '**Need a helping hand?**',
        '',
        'Open a private ticket and tell our team what you need.',
        '',
        '• Order and payment help',
        '• Bug reports and general support',
        '',
        'Want to buy? Use the store panel instead. One open ticket per member.',
      ].join('\n'),
    );
    const icon = guild.iconURL({ size: 256 });
    const container = new ContainerBuilder().setAccentColor(colors.brand);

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
      .addActionRowComponents(this.panelRow());
  }

  panelRow(): ActionRowBuilder<ButtonBuilder> {
    return row(button({ id: ids.ticketOpen, label: 'Open a ticket', style: ButtonStyle.Primary }));
  }

  ticket(member: GuildMember) {
    return embed(
      'primary',
      '🎫 Ticket NEXORA OFFICIAL STORE',
      [
        `Halo <@${member.id}>, ticket kamu sudah dibuat.`,
        '',
        'Jelaskan kebutuhanmu di sini. Staff akan segera membantu.',
        '',
        'Tekan tombol **Tutup Ticket** kalau sudah selesai.',
      ].join('\n'),
    ).addFields(
      { name: 'Dibuka oleh', value: `<@${member.id}>`, inline: true },
      {
        name: 'Waktu',
        value: `<t:${Math.floor(Date.now() / 1000)}:F>`,
        inline: true,
      },
    );
  }

  ticketRow() {
    return row(
      button({
        id: ids.ticketClose,
        label: 'Tutup Ticket',
        emoji: '🔒',
        style: ButtonStyle.Danger,
      }),
    );
  }

  closeConfirm() {
    return embed(
      'warning',
      '🔒 Tutup ticket?',
      'Channel ini akan dihapus setelah ticket ditutup. Tindakan ini tidak bisa dibatalkan.',
    );
  }

  closeRow() {
    return row(
      button({
        id: ids.ticketCloseConfirm,
        label: 'Ya, tutup',
        emoji: '🔒',
        style: ButtonStyle.Danger,
      }),
      button({ id: ids.ticketCloseCancel, label: 'Batal', style: ButtonStyle.Secondary }),
    );
  }

  closedBy(userId: string) {
    return embed(
      'danger',
      '🔒 Ticket ditutup',
      `Ticket ditutup oleh <@${userId}>. Channel akan dihapus dalam 5 detik.`,
    );
  }
}
