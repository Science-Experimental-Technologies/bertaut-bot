import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Guild,
  GuildMember,
} from 'discord.js';

export class TicketViews {
  panel(guild: Guild): EmbedBuilder {
    return new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🎫 BERTAUT Support')
      .setDescription(
        [
          '**Butuh bantuan?**',
          '',
          'Buka ticket kalau ada pertanyaan, masalah, atau butuh bantuan staff.',
          '',
          '• Jelaskan masalahmu dengan jelas.',
          '• Staff akan membalas secepatnya.',
          '• Jangan buka ticket untuk hal yang bisa ditanyakan di channel publik.',
        ].join('\n'),
      )
      .setThumbnail(guild.iconURL({ size: 256 }))
      .setFooter({ text: 'BERTAUT Support' })
      .setTimestamp();
  }

  panelRow(): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket_open')
        .setLabel('Buka Ticket')
        .setEmoji('🎫')
        .setStyle(ButtonStyle.Primary),
    );
  }

  ticket(member: GuildMember): EmbedBuilder {
    return new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🎫 Ticket BERTAUT')
      .setDescription(
        [
          `Halo <@${member.id}>, ticket kamu sudah dibuat.`,
          '',
          'Jelaskan kebutuhanmu di sini. Staff akan segera membantu.',
          '',
          'Tekan tombol **Tutup Ticket** kalau sudah selesai.',
        ].join('\n'),
      )
      .addFields(
        { name: 'Dibuka oleh', value: `<@${member.id}>`, inline: true },
        {
          name: 'Waktu',
          value: `<t:${Math.floor(Date.now() / 1000)}:F>`,
          inline: true,
        },
      )
      .setFooter({ text: 'BERTAUT Support' })
      .setTimestamp();
  }

  ticketRow(): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket_close')
        .setLabel('Tutup Ticket')
        .setEmoji('🔒')
        .setStyle(ButtonStyle.Danger),
    );
  }

  closeConfirm(): EmbedBuilder {
    return new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle('🔒 Tutup ticket?')
      .setDescription(
        'Channel ini akan dihapus setelah ticket ditutup. Tindakan ini tidak bisa dibatalkan.',
      );
  }

  closeRow(): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket_close_confirm')
        .setLabel('Ya, tutup')
        .setEmoji('🔒')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('ticket_close_cancel')
        .setLabel('Batal')
        .setStyle(ButtonStyle.Secondary),
    );
  }

  closedBy(userId: string): EmbedBuilder {
    return new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle('🔒 Ticket ditutup')
      .setDescription(`Ticket ditutup oleh <@${userId}>. Channel akan dihapus dalam 5 detik.`)
      .setTimestamp();
  }
}
