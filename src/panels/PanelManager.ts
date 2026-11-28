import {
  ActionRowBuilder,
  ButtonBuilder,
  Client,
  EmbedBuilder,
  Guild,
  Message,
} from 'discord.js';
import { PanelStateStore } from '../storage/PanelStateStore';

export interface PanelPayload {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

export abstract class PanelManager {
  constructor(
    protected readonly client: Client,
    protected readonly guildId: string,
    protected readonly channelId: string,
    protected readonly stateStore: PanelStateStore,
  ) {}

  protected abstract buildPayload(guild: Guild): PanelPayload;

  async ensure(force = false): Promise<Message> {
    const guild = await this.client.guilds.fetch(this.guildId);
    const channel = await guild.channels.fetch(this.channelId).catch(() => null);

    if (!channel?.isTextBased()) {
      throw new Error(`Panel channel ${this.channelId} is not a text channel`);
    }

    const state = this.stateStore.get();
    let existing: Message | null = null;

    if (state?.channelId === this.channelId && state.messageId) {
      existing = await channel.messages.fetch(state.messageId).catch(() => null);
    }

    const payload = this.buildPayload(guild);

    if (existing && !force) {
      await existing.edit(payload);
      return existing;
    }

    if (existing) {
      await existing.delete().catch(() => {});
    }

    const message = await channel.send(payload);
    this.stateStore.set({ channelId: this.channelId, messageId: message.id });
    return message;
  }
}
