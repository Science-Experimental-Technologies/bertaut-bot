import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ChannelType,
  EmbedBuilder,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
  type APIEmbedField,
  type ButtonInteraction,
  type Guild,
} from 'discord.js';
import { JsonRepository } from '../../core/repository';
import { TicketRecord, ticketSchema } from './ticket.schema';
import { TicketRepository } from './ticket.repository';
import { nextTicketName, TicketService, TicketServiceDeps } from './ticket.service';
import { TicketViews } from './ticket.views';

interface LogEntry {
  title: string;
  description: string;
  fields?: APIEmbedField[];
}

function makeLogger() {
  const entries: LogEntry[] = [];
  const logger = {
    log: async (title: string, description: string, fields?: APIEmbedField[]) => {
      entries.push({ title, description, fields });
    },
    error: () => {},
  };

  return { logger, entries };
}

class RecordingTicketViews extends TicketViews {
  readonly calls = {
    ticket: [] as GuildMember[],
    ticketRow: 0,
    closeConfirm: 0,
    closeRow: 0,
    closedBy: [] as string[],
  };

  override ticket(member: GuildMember) {
    this.calls.ticket.push(member);
    return super.ticket(member);
  }

  override ticketRow() {
    this.calls.ticketRow += 1;
    return super.ticketRow();
  }

  override closeConfirm() {
    this.calls.closeConfirm += 1;
    return super.closeConfirm();
  }

  override closeRow() {
    this.calls.closeRow += 1;
    return super.closeRow();
  }

  override closedBy(userId: string) {
    this.calls.closedBy.push(userId);
    return super.closedBy(userId);
  }
}

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), 'bertaut-tickets-'));
  const { logger, entries } = makeLogger();
  const repository = new TicketRepository(
    new JsonRepository(path.join(dir, 'tickets.json'), ticketSchema, logger),
  );
  const views = new RecordingTicketViews();
  const deps: TicketServiceDeps = {
    config: {
      ticketCategoryId: 'category-1',
      staffRoleIds: ['staff-1'],
      staffPingRoleIds: ['ping-1'],
    },
    repository,
    logger,
    views,
  };

  return { deps, repository, service: new TicketService(deps), views, loggerEntries: entries };
}

function record(overrides: Partial<TicketRecord> = {}): TicketRecord {
  return {
    channelId: 'channel-1',
    userId: 'user-1',
    username: 'anna',
    openedAt: 1_795_900_000_000,
    ...overrides,
  };
}

function member(): GuildMember {
  return {
    id: 'user-1',
    user: { username: 'anna', tag: 'anna#0001' },
  } as unknown as GuildMember;
}

test('nextTicketName memakai nama dasar lalu menambah sufiks', () => {
  assert.equal(nextTicketName([], 'anna'), 'ticket-anna');
  assert.equal(nextTicketName(['ticket-anna'], 'anna'), 'ticket-anna-2');
  assert.equal(nextTicketName(['ticket-anna', 'ticket-anna-2'], 'anna'), 'ticket-anna-3');
  assert.equal(nextTicketName([], 'Änna!'), 'ticket-nna');
});

test('open membuat channel, menyimpan record, dan mengirim panel ticket', async () => {
  const { service, repository, views, loggerEntries } = await setup();
  const created: Array<{
    name: string;
    type: ChannelType;
    parent: string;
    topic: string;
    permissionOverwrites: Array<{ id: string; allow?: bigint[]; deny?: bigint[] }>;
  }> = [];
  const sent: Array<{
    content: string;
    embeds: EmbedBuilder[];
    components: ActionRowBuilder<ButtonBuilder>[];
  }> = [];
  const channel = {
    id: 'channel-baru',
    isTextBased: () => true,
    send: async (payload: {
      content: string;
      embeds: EmbedBuilder[];
      components: ActionRowBuilder<ButtonBuilder>[];
    }) => {
      sent.push(payload);
    },
  };
  const guild = {
    channels: {
      cache: [] as Array<{ name: string }>,
      fetch: async () => null,
      create: async (payload: {
        name: string;
        type: ChannelType;
        parent: string;
        topic: string;
        permissionOverwrites: Array<{ id: string; allow?: bigint[]; deny?: bigint[] }>;
      }) => {
        created.push(payload);
        return channel;
      },
    },
    members: {
      fetch: async () => member(),
      me: { id: 'bot-1' },
    },
    roles: { everyone: { id: 'everyone' } },
  };
  const replies: string[] = [];
  const interaction = {
    guild,
    user: { id: 'user-1', tag: 'anna#0001' },
    deferReply: async () => {},
    editReply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
    reply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
  };

  await service.open(interaction as unknown as ButtonInteraction);

  assert.equal(created.length, 1);
  const options = created[0];
  assert.ok(options);
  assert.equal(options.name, 'ticket-anna');
  assert.equal(options.type, ChannelType.GuildText);
  assert.equal(options.parent, 'category-1');
  assert.match(options.topic, /Ticket untuk anna#0001 \(user-1\)/);
  assert.equal(options.permissionOverwrites.length, 4);

  const everyone = options.permissionOverwrites.find((item) => item.id === 'everyone');
  assert.deepEqual(everyone?.deny, [PermissionFlagsBits.ViewChannel]);

  const owner = options.permissionOverwrites.find((item) => item.id === 'user-1');
  assert.ok(owner?.allow?.includes(PermissionFlagsBits.SendMessages));
  assert.ok(owner?.allow?.includes(PermissionFlagsBits.ReadMessageHistory));

  const bot = options.permissionOverwrites.find((item) => item.id === 'bot-1');
  assert.ok(bot?.allow?.includes(PermissionFlagsBits.ManageChannels));

  const staff = options.permissionOverwrites.find((item) => item.id === 'staff-1');
  assert.ok(staff?.allow?.includes(PermissionFlagsBits.ManageMessages));

  const saved = await repository.get('user-1');
  assert.equal(saved?.channelId, 'channel-baru');
  assert.equal(saved?.username, 'anna');
  assert.equal(typeof saved?.openedAt, 'number');

  assert.equal(sent.length, 1);
  assert.match(sent[0]?.content ?? '', /<@&ping-1>/);
  assert.match(sent[0]?.content ?? '', /<@user-1>/);
  assert.equal(sent[0]?.embeds.length, 1);
  assert.equal(sent[0]?.embeds[0]?.toJSON().title, '🎫 Ticket BERTAUT');
  assert.equal(sent[0]?.components.length, 1);
  assert.equal(sent[0]?.components[0]?.toJSON().components[0]?.custom_id, 'ticket_close');
  assert.deepEqual(
    views.calls.ticket.map((item) => item.id),
    ['user-1'],
  );
  assert.equal(views.calls.ticketRow, 1);
  assert.deepEqual(replies, ['✅ Ticket dibuat: <#channel-baru>']);
  assert.deepEqual(loggerEntries, []);
});

test('open dengan tiket yang sudah ada tidak membuat channel', async () => {
  const { service, repository } = await setup();
  await repository.set('user-1', record());

  const replies: string[] = [];
  const created: unknown[] = [];
  const guild = {
    channels: {
      fetch: async () => ({ id: 'channel-1' }),
      create: async (options: unknown) => {
        created.push(options);
        return { id: 'channel-baru' };
      },
    },
    members: { fetch: async () => null },
    roles: { everyone: { id: 'everyone' } },
  };
  const interaction = {
    guild,
    user: { id: 'user-1' },
    deferReply: async () => {},
    editReply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
    reply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
  };

  await service.open(interaction as unknown as ButtonInteraction);

  assert.match(replies.join('\n'), /kamu sudah punya ticket/i);
  assert.equal(created.length, 0);
});

test('open tanpa guild menolak tanpa menyentuh repository', async () => {
  const { service } = await setup();

  const replies: string[] = [];
  const interaction = {
    guild: null,
    user: { id: 'user-1' },
    reply: async (payload: { content: string }) => {
      replies.push(payload.content);
    },
  };

  await service.open(interaction as unknown as ButtonInteraction);

  assert.match(replies.join('\n'), /hanya bisa dibuka di server/i);
});

test('askClose menampilkan konfirmasi untuk pemilik ticket', async () => {
  const { service, repository, views } = await setup();
  await repository.set('user-1', record({ channelId: 'channel-1' }));

  const replies: Array<{
    embeds?: EmbedBuilder[];
    components?: ActionRowBuilder<ButtonBuilder>[];
    flags?: number;
  }> = [];
  const guild = {
    members: {
      fetch: async () => ({
        permissions: { has: () => false },
        roles: { cache: { has: () => false } },
      }),
    },
  };
  const interaction = {
    guild,
    channelId: 'channel-1',
    user: { id: 'user-1' },
    reply: async (payload: {
      embeds?: EmbedBuilder[];
      components?: ActionRowBuilder<ButtonBuilder>[];
      flags?: number;
    }) => {
      replies.push(payload);
    },
  };

  await service.askClose(interaction as unknown as ButtonInteraction);

  assert.equal(replies.length, 1);
  assert.equal(replies[0]?.flags, MessageFlags.Ephemeral);
  assert.equal(replies[0]?.embeds?.[0]?.toJSON().title, '🔒 Tutup ticket?');
  assert.equal(
    replies[0]?.components?.[0]?.toJSON().components[0]?.custom_id,
    'ticket_close_confirm',
  );
  assert.equal(views.calls.closeConfirm, 1);
  assert.equal(views.calls.closeRow, 1);
});

test('confirmClose menghapus record, mengirim embed, log, dan menghapus channel', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const { service, repository, views, loggerEntries } = await setup();
  await repository.set('user-1', record({ channelId: 'channel-1' }));

  const updates: Array<{ content: string }> = [];
  const sent: Array<{ embeds: EmbedBuilder[] }> = [];
  let deletes = 0;
  const channel = {
    id: 'channel-1',
    isTextBased: () => true,
    send: async (payload: { embeds: EmbedBuilder[] }) => {
      sent.push(payload);
    },
    delete: async () => {
      deletes += 1;
    },
  };
  const guild = {
    members: {
      fetch: async () => ({
        permissions: { has: () => false },
        roles: { cache: { has: () => false } },
      }),
    },
    channels: { fetch: async () => channel },
  };
  const interaction = {
    guild,
    channelId: 'channel-1',
    user: { id: 'user-1', tag: 'anna#0001' },
    update: async (payload: { content: string }) => {
      updates.push(payload);
    },
  };

  await service.confirmClose(interaction as unknown as ButtonInteraction);

  assert.equal(await repository.get('user-1'), null);
  assert.equal(updates.length, 1);
  assert.match(updates[0]?.content ?? '', /Ticket ditutup/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.embeds[0]?.toJSON().title, '🔒 Ticket ditutup');
  assert.deepEqual(views.calls.closedBy, ['user-1']);
  assert.equal(loggerEntries.length, 1);
  assert.equal(loggerEntries[0]?.title, '🔒 Ticket ditutup');
  assert.equal(loggerEntries[0]?.fields?.[1]?.value, '<#channel-1>');
  assert.equal(deletes, 0);

  t.mock.timers.tick(5000);
  assert.equal(deletes, 1);
});

test('cleanupStale menghapus record untuk channel yang sudah tidak ada', async () => {
  const { service, repository } = await setup();
  await repository.set('user-1', record({ channelId: 'channel-1' }));
  await repository.set('user-2', record({ channelId: 'channel-2', userId: 'user-2' }));

  const guild = {
    channels: {
      fetch: async (id: string) => (id === 'channel-1' ? { id } : null),
    },
  };

  const removed = await service.cleanupStale(guild as unknown as Guild);

  assert.equal(removed, 1);
  assert.equal(await repository.get('user-2'), null);
  assert.ok(await repository.get('user-1'));
});
