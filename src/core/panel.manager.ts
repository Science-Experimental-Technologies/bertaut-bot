import {
  ActionRowBuilder,
  ButtonBuilder,
  type Client,
  EmbedBuilder,
  type Guild,
  type Message,
} from 'discord.js';
import type { PanelStateStore } from '../features/tickets/panel.state';

export interface PanelPayload {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

export interface PanelDescriptor {
  name: string;
  guildId: string;
  channelId: string;
}

export interface PanelLogger {
  error(message: unknown): void;
}

export abstract class PanelManager {
  constructor(
    protected readonly client: Client,
    protected readonly descriptor: PanelDescriptor,
    protected readonly state: PanelStateStore,
    protected readonly logger: PanelLogger,
  ) {}

  protected abstract buildPayload(guild: Guild): PanelPayload;

  async ensure(force = false): Promise<Message> {
    const { name, guildId, channelId } = this.descriptor;
    const guild = await this.client.guilds.fetch(guildId);
    const channel = await guild.channels.fetch(channelId).catch(() => null);

    if (!channel?.isTextBased() || !('messages' in channel) || !('send' in channel)) {
      throw new Error(`Panel ${name}: channel ${channelId} is not a text channel`);
    }

    const state = this.state.get();
    let existing: Message | null = null;

    if (state?.channelId === channelId && state.messageId) {
      existing = await channel.messages.fetch(state.messageId).catch(() => null);
    }

    const payload = this.buildPayload(guild);

    if (existing && !force) {
      try {
        return await existing.edit(payload);
      } catch (error) {
        this.logger.error(`Panel ${name}: gagal edit pesan ${existing.id}: ${String(error)}`);
        throw error;
      }
    }

    if (existing) {
      await existing.delete().catch(() => {});
    }

    let message: Message;

    try {
      message = await channel.send(payload);
    } catch (error) {
      this.logger.error(`Panel ${name}: gagal kirim panel: ${String(error)}`);
      throw error;
    }

    this.state.set({ channelId, messageId: message.id });
    return message;
  }
}
