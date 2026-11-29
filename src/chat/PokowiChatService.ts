import { Client, Message } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { StaffLogger } from '../services/StaffLogger';
import { ChatCompletionClient, RateLimitError } from './OpenAICompatibleClient';
import { FallbackChatClient, TierStats } from './FallbackChatClient';
import { buildPokowiMessages, ChatTurn } from './PokowiPrompt';

const SYSTEM_PROMPT = [
  'Kamu Pokowi, bot komunitas BERTAUT.',
  'Gaya bicara: slang Gen-Z Indonesia, santai, akrab, dan singkat 1-3 kalimat.',
  'Jawab relevan dengan konteks percakapan di channel #general.',
  'Fokus topik: software, coding, AI, gadget, game, dan komunitas.',
  'Jangan toxic, SARA, NSFW, doxxing, atau menyinggung member.',
  'Jangan mengaku sebagai manusia. Kalau tidak tahu, bilang belum tahu.',
  'Jangan memakai markdown berlebihan; cukup teks chat biasa.',
].join(' ');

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

    try {
      if (message.channel.isTextBased() && 'sendTyping' in message.channel) {
        await message.channel.sendTyping().catch(() => {});
      }

      const history = await this.fetchHistory(message);
      const messages: ChatTurn[] = buildPokowiMessages({
        history,
        trigger: message,
        botUserId: this.client.user?.id ?? '',
        prefix: this.config.pokowiPrefix,
        systemPrompt: SYSTEM_PROMPT,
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

      await message.reply({
        content: truncateReply(answer),
        allowedMentions: { parse: [], repliedUser: false },
      });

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
      this.inFlight = false;
    }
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

function truncateReply(value: string): string {
  const text = value.trim();

  if (text.length <= DISCORD_REPLY_LIMIT) {
    return text;
  }

  return `${text.slice(0, DISCORD_REPLY_LIMIT - 1).trimEnd()}…`;
}
