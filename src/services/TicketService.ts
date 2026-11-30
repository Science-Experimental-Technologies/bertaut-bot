import {
  ButtonInteraction,
  ChannelType,
  Guild,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { StaffLogger } from './StaffLogger';
import { TicketRepository } from '../storage/TicketRepository';
import { TicketViews } from '../ui/TicketViews';

export class TicketService {
  constructor(
    private readonly config: BotConfig,
    private readonly tickets: TicketRepository,
    private readonly logger: StaffLogger,
    private readonly views: TicketViews,
  ) {}

  async open(interaction: ButtonInteraction): Promise<void> {
    if (!interaction.guild) {
      await interaction.reply({
        content: '❌ Ticket hanya bisa dibuka di server.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const userId = interaction.user.id;
    const existing = this.tickets.get(userId);

    if (existing) {
      const existingChannel = await guild.channels.fetch(existing.channelId).catch(() => null);

      if (existingChannel) {
        await interaction.editReply({
          content: `🎫 Kamu sudah punya ticket: <#${existing.channelId}>`,
        });
        return;
      }

      this.tickets.delete(userId);
    }

    const member = await guild.members.fetch(userId).catch(() => null);

    if (!member) {
      await interaction.editReply({ content: '❌ Member tidak ditemukan. Coba lagi.' });
      return;
    }

    const me = guild.members.me;

    if (!me) {
      await interaction.editReply({ content: '❌ Bot tidak punya akses ke server ini.' });
      return;
    }

    const overwrites = [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: userId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
      {
        id: me.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageMessages,
          PermissionFlagsBits.ManageChannels,
        ],
      },
      ...this.config.staffRoleIds.map((roleId) => ({
        id: roleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageMessages,
        ],
      })),
    ];

    const channel = await guild.channels.create({
      name: this.nextTicketName(guild, member.user.username),
      type: ChannelType.GuildText,
      parent: this.config.ticketCategoryId,
      topic: `Ticket untuk ${member.user.tag} (${member.id})`,
      permissionOverwrites: overwrites,
    });

    this.tickets.set(userId, {
      channelId: channel.id,
      userId,
      username: member.user.username,
      openedAt: new Date().toISOString(),
    });

    await channel.send({
      content: `${this.staffMentions()} <@${userId}>`,
      embeds: [this.views.ticket(member)],
      components: [this.views.ticketRow()],
    });

    await interaction.editReply({ content: `✅ Ticket dibuat: <#${channel.id}>` });

    await this.logger.log('🎫 Ticket baru', `<@${userId}> membuka ticket <#${channel.id}>.`, [
      { name: 'Member', value: member.user.tag, inline: true },
      { name: 'Channel', value: `<#${channel.id}>`, inline: true },
    ]);
  }

  async askClose(interaction: ButtonInteraction): Promise<void> {
    if (!interaction.guild) {
      return;
    }

    const entry = this.tickets.findByChannel(interaction.channelId);

    if (!entry) {
      await interaction.reply({
        content: '❌ Ticket tidak ditemukan.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const [ownerId] = entry;
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);

    if (interaction.user.id !== ownerId && !this.isStaff(member)) {
      await interaction.reply({
        content: '❌ Hanya pemilik ticket atau staff yang bisa menutup ticket ini.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.reply({
      embeds: [this.views.closeConfirm()],
      components: [this.views.closeRow()],
      flags: MessageFlags.Ephemeral,
    });
  }

  async confirmClose(interaction: ButtonInteraction): Promise<void> {
    if (!interaction.guild) {
      return;
    }

    const entry = this.tickets.findByChannel(interaction.channelId);

    if (!entry) {
      await interaction.update({
        content: '❌ Ticket tidak ditemukan.',
        embeds: [],
        components: [],
      });
      return;
    }

    const [ownerId] = entry;
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);

    if (interaction.user.id !== ownerId && !this.isStaff(member)) {
      await interaction.update({
        content: '❌ Hanya pemilik ticket atau staff yang bisa menutup ticket ini.',
        embeds: [],
        components: [],
      });
      return;
    }

    const channel = await interaction.guild.channels.fetch(interaction.channelId).catch(() => null);
    this.tickets.delete(ownerId);

    await interaction.update({
      content: '🔒 Ticket ditutup. Channel akan dihapus dalam 5 detik.',
      embeds: [],
      components: [],
    });

    if (!channel) {
      return;
    }

    if (channel.isTextBased()) {
      await channel.send({ embeds: [this.views.closedBy(interaction.user.id)] }).catch(() => {});
    }
    await this.logger.log(
      '🔒 Ticket ditutup',
      `<#${channel.id}> ditutup oleh <@${interaction.user.id}>.`,
      [
        { name: 'Ditutup oleh', value: interaction.user.tag, inline: true },
        { name: 'Channel', value: `<#${channel.id}>`, inline: true },
      ],
    );

    setTimeout(() => {
      void channel.delete().catch(() => {});
    }, 5000);
  }

  handleChannelDelete(channel: { id: string }): void {
    const entry = this.tickets.findByChannel(channel.id);

    if (entry) {
      this.tickets.delete(entry[0]);
    }
  }

  async cleanupStale(guild: Guild): Promise<number> {
    let removed = 0;

    for (const [userId, ticket] of Object.entries(this.tickets.all())) {
      const channel = await guild.channels.fetch(ticket.channelId).catch(() => null);

      if (!channel) {
        this.tickets.delete(userId);
        removed += 1;
      }
    }

    return removed;
  }

  private isStaff(member: GuildMember | null): boolean {
    if (!member) {
      return false;
    }

    if (member.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return true;
    }

    return this.config.staffRoleIds.some((roleId) => member.roles.cache.has(roleId));
  }

  private staffMentions(): string {
    return this.config.staffPingRoleIds.map((roleId) => `<@&${roleId}>`).join(' ');
  }

  private nextTicketName(guild: Guild, username: string): string {
    const sanitized =
      username
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '')
        .slice(0, 20) || 'user';
    const base = `ticket-${sanitized}`;
    let name = base;
    let suffix = 2;

    while (guild.channels.cache.some((channel) => channel.name === name)) {
      name = `${base}-${suffix}`;
      suffix += 1;
    }

    return name;
  }
}
