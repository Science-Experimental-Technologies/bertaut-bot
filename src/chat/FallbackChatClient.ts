import {
  ChatCompletionClient,
  CompletionRequest,
  RateLimitError,
} from './OpenAICompatibleClient';

export interface ChatTier {
  client: ChatCompletionClient;
  model: string;
}

export interface TierStats {
  tiers: string[];
  lastTier: string | null;
  lastLatencyMs: number | null;
  successes: number;
  rateLimits: number;
}

export class FallbackChatClient implements ChatCompletionClient {
  private lastTier: string | null = null;
  private lastLatencyMs: number | null = null;
  private successes = 0;
  private rateLimits = 0;

  constructor(private readonly tiers: ChatTier[]) {}

  async complete(request: CompletionRequest): Promise<string> {
    let lastRateLimit: RateLimitError | null = null;

    for (const tier of this.tiers) {
      const startedAt = Date.now();

      try {
        const answer = await tier.client.complete({ ...request, model: tier.model });
        this.lastTier = tier.model;
        this.lastLatencyMs = Date.now() - startedAt;
        this.successes += 1;
        return answer;
      } catch (error) {
        if (!(error instanceof RateLimitError)) {
          throw error;
        }
        this.rateLimits += 1;
        lastRateLimit = error;
      }
    }

    throw lastRateLimit ?? new Error('FallbackChatClient has no tiers');
  }

  getStats(): TierStats {
    return {
      tiers: this.tiers.map((tier) => tier.model),
      lastTier: this.lastTier,
      lastLatencyMs: this.lastLatencyMs,
      successes: this.successes,
      rateLimits: this.rateLimits,
    };
  }
}
