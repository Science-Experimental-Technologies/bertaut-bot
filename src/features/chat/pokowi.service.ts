import type { Message } from 'discord.js';
import { FallbackChatClient } from './clients/fallback.client';
import type { TierStats } from './clients/fallback.client';
import { Cooldown, matchesTrigger, truncateForDiscord } from './pokowi.logic';
import { buildPokowiMessages, POKOWI_SYSTEM_PROMPT } from './pokowi.prompt';
import type { PromptMessageLike } from './pokowi.prompt';
import { RateLimitError } from './types';
import type { ChatCompletionClient } from './types';

const TYPING_REFRESH_MS = 8000;

export interface PokowiServiceConfig {
  pokowiEnabled: boolean;
  pokowiChannelId: string;
  pokowiPrefix: string;
  pokowiCooldownMs: number;
  pokowiMemoryLimit: number;
  pokowiMessageCharLimit: number;
  pokowiTotalCharLimit: number;
  pokowiModel: string;
  pokowiMaxTokens: number;
}

export interface PokowiServiceLogger {
  log(
    title: string,
    description: string,
    fields?: Array<{ name: string; value: string }>,
  ): Promise<unknown>;
}

export interface PokowiSender {
  replyMessage(message: Message, content: string): Promise<void>;
  sendMessage(message: Message, content: string): Promise<void>;
  sendTyping(message: Message): Promise<void>;
  react(message: Message, emoji: string): Promise<void>;
}

export interface PokowiChatStatus {
  enabled: boolean;
  inFlight: boolean;
  lastAttemptAt: number;
  lastReplyAt: number;
  replies: number;
  errors: number;
  tier: TierStats | null;
}

export interface PokowiServiceOptions {
  config: PokowiServiceConfig;
  ai: ChatCompletionClient;
  logger: PokowiServiceLogger;
  sender?: PokowiSender;
}

export const discordSender: PokowiSender = {
  async replyMessage(message, content) {
    await message.reply({ content, allowedMentions: { parse: [], repliedUser: false } });
  },
  async sendMessage(message, content) {
    if (!message.channel.isTextBased() || !('send' in message.channel)) {
      return;
    }

    await message.channel.send({ content, allowedMentions: { parse: [] } });
  },
  async sendTyping(message) {
    if (!message.channel.isTextBased() || !('sendTyping' in message.channel)) {
      return;
    }

    await message.channel.sendTyping().catch(() => {});
  },
  async react(message, emoji) {
    await message.react(emoji).catch(() => {});
  },
};

export class PokowiService {
  private lastAttemptAt = 0;
  private lastReplyAt = 0;
  private replies = 0;
  private errors = 0;
  private readonly inFlight = new Set<string>();
  private readonly cooldown: Cooldown;
  private readonly sender: PokowiSender;

  constructor(private readonly options: PokowiServiceOptions) {
    this.cooldown = new Cooldown(options.config.pokowiCooldownMs);
    this.sender = options.sender ?? discordSender;
  }

  getStatus(): PokowiChatStatus {
    const { config, ai } = this.options;

    return {
      enabled: config.pokowiEnabled,
      inFlight: this.inFlight.size > 0,
      lastAttemptAt: this.lastAttemptAt,
      lastReplyAt: this.lastReplyAt,
      replies: this.replies,
      errors: this.errors,
      tier: ai instanceof FallbackChatClient ? ai.getStats() : null,
    };
  }

  async handleMessage(message: Message): Promise<void> {
    const { config, ai, logger } = this.options;

    if (!config.pokowiEnabled) {
      return;
    }

    if (message.author.bot || message.channelId !== config.pokowiChannelId) {
      return;
    }

    const botUserId = message.client.user?.id ?? '';
    const reply = await resolveReplyContext(message, botUserId);
    const trigger = matchesTrigger(message.content, config.pokowiPrefix, botUserId);

    if (trigger === null && !reply.isReplyToBot) {
      return;
    }

    if (this.inFlight.has(message.channelId) || !this.cooldown.take(message.author.id)) {
      await this.sender.react(message, '⏳');
      return;
    }

    this.lastAttemptAt = Date.now();
    this.inFlight.add(message.channelId);

    let stopTyping: () => void = () => {};

    try {
      stopTyping = startTypingKeepAlive(this.sender, message);

      const history = await fetchHistory(message, config.pokowiMemoryLimit);
      const messages = buildPokowiMessages({
        history,
        trigger: message,
        botUserId,
        prefix: config.pokowiPrefix,
        systemPrompt: POKOWI_SYSTEM_PROMPT,
        messageCharLimit: config.pokowiMessageCharLimit,
        totalCharLimit: config.pokowiTotalCharLimit,
        replyContext: reply.messages,
      });

      const answer = await ai.complete({
        model: config.pokowiModel,
        messages,
        maxTokens: config.pokowiMaxTokens,
        temperature: 0.8,
      });

      if (!answer) {
        return;
      }

      await this.sendAnswer(message, truncateForDiscord(answer));

      this.replies += 1;
      this.lastReplyAt = Date.now();
    } catch (error) {
      if (error instanceof RateLimitError) {
        return;
      }

      this.errors += 1;
      await logger
        .log('⚠️ Pokowi error', `Gagal menjawab di <#${message.channelId}>.`, [
          {
            name: 'Error',
            value: truncateForDiscord(error instanceof Error ? error.message : String(error)),
          },
        ])
        .catch(() => {});
    } finally {
      stopTyping();
      this.inFlight.delete(message.channelId);
    }
  }

  private async sendAnswer(message: Message, content: string): Promise<void> {
    try {
      await this.sender.replyMessage(message, content);
      return;
    } catch (error) {
      // The trigger message can be deleted while the model is still thinking.
      if (!isUnknownMessageReference(error)) {
        throw error;
      }
    }

    await this.sender.sendMessage(message, content);
  }
}

function referencedMessageOf(message: Message): Message | null {
  return (message as Message & { referencedMessage?: Message | null }).referencedMessage ?? null;
}

async function fetchMessage(message: Message, id: string): Promise<Message | null> {
  if (!('messages' in message.channel)) {
    return null;
  }

  return message.channel.messages.fetch(id).catch(() => null);
}

async function resolveReplyContext(
  message: Message,
  botUserId: string,
): Promise<{ isReplyToBot: boolean; messages: PromptMessageLike[] }> {
  const referenceId = message.reference?.messageId;

  if (!referenceId) {
    return { isReplyToBot: false, messages: [] };
  }

  const target = referencedMessageOf(message) ?? (await fetchMessage(message, referenceId));

  if (!target || target.author.id !== botUserId) {
    return { isReplyToBot: false, messages: [] };
  }

  const context: PromptMessageLike[] = [];
  const parentId = target.reference?.messageId;

  if (parentId) {
    const parent = referencedMessageOf(target) ?? (await fetchMessage(target, parentId));

    if (parent && parent.author.id !== botUserId) {
      context.push(parent);
    }
  }

  context.push(target);

  return { isReplyToBot: true, messages: context };
}

async function fetchHistory(trigger: Message, memoryLimit: number): Promise<PromptMessageLike[]> {
  const channel = trigger.channel;

  if (!('messages' in channel)) {
    return [];
  }

  const limit = Math.max(1, memoryLimit - 1);
  const fetched = await channel.messages.fetch({ limit, before: trigger.id });

  return [...fetched.values()].reverse();
}

function startTypingKeepAlive(sender: PokowiSender, message: Message): () => void {
  const ping = () => {
    void sender.sendTyping(message).catch(() => {});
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
