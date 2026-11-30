import {
  ButtonInteraction,
  ChannelType,
  Guild,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import type { APIEmbedField } from 'discord.js';
import type { TicketRepository } from './ticket.repository';
import type { TicketViews } from './ticket.views';

export interface TicketServiceConfig {
  ticketCategoryId: string;
  staffRoleIds: string[];
  staffPingRoleIds: string[];
}

export interface TicketLogger {
  log(title: string, description: string, fields?: APIEmbedField[]): Promise<void>;
}

export interface TicketServiceDeps {
  config: TicketServiceConfig;
  repository: TicketRepository;
  logger: TicketLogger;
  views: TicketViews;
}

export function nextTicketName(existingNames: readonly string[], username: string): string {
  const sanitized =
    username
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .slice(0, 20) || 'user';
  const base = `ticket-${sanitized}`;
  let name = base;
  let suffix = 2;

  while (existingNames.includes(name)) {
    name = `${base}-${suffix}`;
    suffix += 1;
  }

  return name;
}

export class TicketService {
  constructor(private readonly deps: TicketServiceDeps) {}

  async open(interaction: ButtonInteraction): Promise<void> {
    const guild = interaction.guild;

    if (!guild) {
      await interaction.reply({
        content: '❌ Ticket hanya bisa dibuka di server.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const userId = interaction.user.id;
    const existing = await this.deps.repository.get(userId);

    if (existing) {
      const existingChannel = await guild.channels.fetch(existing.channelId).catch(() => null);

      if (existingChannel) {
        await interaction.editReply({
          content: `🎫 Kamu sudah punya ticket: <#${existing.channelId}>`,
        });
        return;
      }

      await this.deps.repository.delete(userId);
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
      ...this.deps.config.staffRoleIds.map((roleId) => ({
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

    const existingNames = guild.channels.cache.map((channel) => channel.name);
    const channel = await guild.channels.create({
      name: nextTicketName(existingNames, member.user.username),
      type: ChannelType.GuildText,
      parent: this.deps.config.ticketCategoryId,
      topic: `Ticket untuk ${member.user.tag} (${member.id})`,
      permissionOverwrites: overwrites,
    });

    await this.deps.repository.set(userId, {
      channelId: channel.id,
      userId,
      username: member.user.username,
      openedAt: Date.now(),
    });

    await channel.send({
      content: `${this.staffMentions()} <@${userId}>`,
      embeds: [this.deps.views.ticket(member)],
      components: [this.deps.views.ticketRow()],
    });

    await interaction.editReply({ content: `✅ Ticket dibuat: <#${channel.id}>` });

    await this.deps.logger.log('🎫 Ticket baru', `<@${userId}> membuka ticket <#${channel.id}>.`, [
      { name: 'Member', value: member.user.tag, inline: true },
      { name: 'Channel', value: `<#${channel.id}>`, inline: true },
    ]);
  }

  async askClose(interaction: ButtonInteraction): Promise<void> {
    const guild = interaction.guild;

    if (!guild) {
      return;
    }

    const entry = await this.deps.repository.findByChannel(interaction.channelId);

    if (!entry) {
      await interaction.reply({
        content: '❌ Ticket tidak ditemukan.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const [ownerId] = entry;
    const member = await guild.members.fetch(interaction.user.id).catch(() => null);

    if (interaction.user.id !== ownerId && !this.isStaff(member)) {
      await interaction.reply({
        content: '❌ Hanya pemilik ticket atau staff yang bisa menutup ticket ini.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.reply({
      embeds: [this.deps.views.closeConfirm()],
      components: [this.deps.views.closeRow()],
      flags: MessageFlags.Ephemeral,
    });
  }

  async confirmClose(interaction: ButtonInteraction): Promise<void> {
    const guild = interaction.guild;

    if (!guild) {
      return;
    }

    const entry = await this.deps.repository.findByChannel(interaction.channelId);

    if (!entry) {
      await interaction.update({
        content: '❌ Ticket tidak ditemukan.',
        embeds: [],
        components: [],
      });
      return;
    }

    const [ownerId] = entry;
    const member = await guild.members.fetch(interaction.user.id).catch(() => null);

    if (interaction.user.id !== ownerId && !this.isStaff(member)) {
      await interaction.update({
        content: '❌ Hanya pemilik ticket atau staff yang bisa menutup ticket ini.',
        embeds: [],
        components: [],
      });
      return;
    }

    const channel = await guild.channels.fetch(interaction.channelId).catch(() => null);
    await this.deps.repository.delete(ownerId);

    await interaction.update({
      content: '🔒 Ticket ditutup. Channel akan dihapus dalam 5 detik.',
      embeds: [],
      components: [],
    });

    if (!channel) {
      return;
    }

    if (channel.isTextBased()) {
      await channel
        .send({ embeds: [this.deps.views.closedBy(interaction.user.id)] })
        .catch(() => {});
    }

    await this.deps.logger.log(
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

  async handleChannelDelete(channelId: string): Promise<void> {
    const entry = await this.deps.repository.findByChannel(channelId);

    if (entry) {
      await this.deps.repository.delete(entry[0]);
    }
  }

  async cleanupStale(guild: Guild): Promise<number> {
    let removed = 0;

    for (const ticket of await this.deps.repository.all()) {
      const channel = await guild.channels.fetch(ticket.channelId).catch(() => null);

      if (!channel) {
        await this.deps.repository.delete(ticket.userId);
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

    return this.deps.config.staffRoleIds.some((roleId) => member.roles.cache.has(roleId));
  }

  private staffMentions(): string {
    return this.deps.config.staffPingRoleIds.map((roleId) => `<@&${roleId}>`).join(' ');
  }
}
