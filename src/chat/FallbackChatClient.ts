import {
  ChatCompletionClient,
  CompletionRequest,
  RateLimitError,
} from './OpenAICompatibleClient';

export class FallbackChatClient implements ChatCompletionClient {
  constructor(
    private readonly primary: ChatCompletionClient,
    private readonly fallback: ChatCompletionClient,
    private readonly fallbackModel: string,
  ) {}

  async complete(request: CompletionRequest): Promise<string> {
    try {
      return await this.primary.complete(request);
    } catch (error) {
      if (!(error instanceof RateLimitError)) {
        throw error;
      }

      return await this.fallback.complete({ ...request, model: this.fallbackModel });
    }
  }
}
