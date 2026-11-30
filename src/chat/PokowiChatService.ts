import { Client, Message } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { StaffLogger } from '../services/StaffLogger';
import { ChatCompletionClient, RateLimitError } from './OpenAICompatibleClient';
import { FallbackChatClient, TierStats } from './FallbackChatClient';
import { buildPokowiMessages, ChatTurn } from './PokowiPrompt';

import { POKOWI_SYSTEM_PROMPT } from '../features/chat/pokowi.prompt';

export { POKOWI_SYSTEM_PROMPT };

const DISCORD_REPLY_LIMIT = 1900;

export interface PokowiChatStatus {
  enabled: boolean;
  inFlight: boolean;
  lastAttemptAt: number;
  lastReplyAt: number;
  replies: number;
  errors: number;
  tier: TierStats | null;
}

export class PokowiChatService {
  private lastAttemptAt = 0;
  private lastReplyAt = 0;
  private replies = 0;
  private errors = 0;
  private inFlight = false;

  constructor(
    private readonly config: BotConfig,
    private readonly client: Client,
    private readonly ai: ChatCompletionClient,
    private readonly logger: StaffLogger,
  ) {}

  getStatus(): PokowiChatStatus {
    return {
      enabled: this.config.pokowiEnabled,
      inFlight: this.inFlight,
      lastAttemptAt: this.lastAttemptAt,
      lastReplyAt: this.lastReplyAt,
      replies: this.replies,
      errors: this.errors,
      tier: this.ai instanceof FallbackChatClient ? this.ai.getStats() : null,
    };
  }

  async handle(message: Message): Promise<void> {
    if (!this.config.pokowiEnabled) {
      return;
    }

    if (message.author.bot || message.channelId !== this.config.pokowiChannelId) {
      return;
    }

    if (!this.matchesPrefix(message.content)) {
      return;
    }

    const now = Date.now();

    if (this.inFlight || now - this.lastAttemptAt < this.config.pokowiCooldownMs) {
      await message.react('⏳').catch(() => {});
      return;
    }

    this.lastAttemptAt = now;
    this.inFlight = true;

    let stopTyping: () => void = () => {};

    try {
      stopTyping = startTypingKeepAlive(message.channel);

      const history = await this.fetchHistory(message);
      const messages: ChatTurn[] = buildPokowiMessages({
        history,
        trigger: message,
        botUserId: this.client.user?.id ?? '',
        prefix: this.config.pokowiPrefix,
        systemPrompt: POKOWI_SYSTEM_PROMPT,
        messageCharLimit: this.config.pokowiMessageCharLimit,
        totalCharLimit: this.config.pokowiTotalCharLimit,
      });

      const answer = await this.ai.complete({
        model: this.config.pokowiModel,
        messages,
        maxTokens: this.config.pokowiMaxTokens,
        temperature: 0.8,
      });

      if (!answer) {
        return;
      }

      await this.sendAnswer(message, truncateReply(answer));

      this.replies += 1;
      this.lastReplyAt = Date.now();
    } catch (error) {
      if (error instanceof RateLimitError) {
        return;
      }

      this.errors += 1;
      console.error('Pokowi chat failed:', error);
      await this.logger
        .log('⚠️ Pokowi error', `Gagal menjawab di <#${message.channelId}>.`, [
          {
            name: 'Error',
            value: truncateReply(error instanceof Error ? error.message : String(error)),
          },
        ])
        .catch(() => {});
    } finally {
      stopTyping();
      this.inFlight = false;
    }
  }

  private async sendAnswer(message: Message, content: string): Promise<void> {
    try {
      await message.reply({
        content,
        allowedMentions: { parse: [], repliedUser: false },
      });
      return;
    } catch (error) {
      // The trigger message can be deleted while the model is still thinking.
      if (!isUnknownMessageReference(error)) {
        throw error;
      }
    }

    if (!message.channel.isTextBased() || !('send' in message.channel)) {
      return;
    }

    await message.channel.send({ content, allowedMentions: { parse: [] } });
  }

  private matchesPrefix(content: string): boolean {
    const prefix = this.config.pokowiPrefix;
    const pattern = new RegExp(`^\\s*${escapeRegExp(prefix)}\\b`, 'i');
    return pattern.test(content);
  }

  private async fetchHistory(trigger: Message): Promise<Message[]> {
    const channel = trigger.channel;

    if (!('messages' in channel)) {
      return [];
    }

    const limit = Math.max(1, this.config.pokowiMemoryLimit - 1);
    const fetched = await channel.messages.fetch({ limit, before: trigger.id });

    return [...fetched.values()].reverse();
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const TYPING_REFRESH_MS = 8000;

function startTypingKeepAlive(channel: Message['channel']): () => void {
  if (!channel.isTextBased() || !('sendTyping' in channel)) {
    return () => {};
  }

  const target = channel;
  const ping = () => {
    void target.sendTyping().catch(() => {});
  };

  ping();
  const timer = setInterval(ping, TYPING_REFRESH_MS);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return () => clearInterval(timer);
}

function isUnknownMessageReference(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const code = (error as { code?: number }).code;

  return (
    (code === 50035 || code === 10008) &&
    /MESSAGE_REFERENCE_UNKNOWN_MESSAGE|Unknown Message/i.test(error.message)
  );
}

function truncateReply(value: string): string {
  const text = value.trim();

  if (text.length <= DISCORD_REPLY_LIMIT) {
    return text;
  }

  return `${text.slice(0, DISCORD_REPLY_LIMIT - 1).trimEnd()}…`;
}
