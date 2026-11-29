import {
  ChatCompletionClient,
  CompletionRequest,
  RateLimitError,
} from './OpenAICompatibleClient';

export interface ChatTier {
  client: ChatCompletionClient;
  model: string;
}

export class FallbackChatClient implements ChatCompletionClient {
  constructor(private readonly tiers: ChatTier[]) {}

  async complete(request: CompletionRequest): Promise<string> {
    let lastRateLimit: RateLimitError | null = null;

    for (const tier of this.tiers) {
      try {
        return await tier.client.complete({ ...request, model: tier.model });
      } catch (error) {
        if (!(error instanceof RateLimitError)) {
          throw error;
        }
        lastRateLimit = error;
      }
    }

    throw lastRateLimit ?? new Error('FallbackChatClient has no tiers');
  }
}
