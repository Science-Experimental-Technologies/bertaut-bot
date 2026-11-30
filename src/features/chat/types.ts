export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatTurn {
  role: ChatRole;
  content: string;
}

export interface CompletionRequest {
  model: string;
  messages: ChatTurn[];
  maxTokens: number;
  temperature: number;
}

export interface ChatCompletionClient {
  complete(request: CompletionRequest): Promise<string>;
}

export class RateLimitError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'RateLimitError';
  }
}
