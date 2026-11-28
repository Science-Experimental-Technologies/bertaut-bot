import { ChatTurn } from './PokowiPrompt';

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

interface CompletionChoice {
  message?: {
    content?: string | Array<{ type?: string; text?: string }>;
  };
}

interface CompletionResponse {
  choices?: CompletionChoice[];
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

export class OpenAICompatibleClient implements ChatCompletionClient {
  constructor(
    private readonly endpoint: string,
    private readonly apiKey: string,
    private readonly timeoutMs = 60_000,
  ) {}

  async complete(request: CompletionRequest): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: request.model,
          messages: request.messages,
          max_tokens: request.maxTokens,
          temperature: request.temperature,
        }),
        signal: controller.signal,
      });

      const raw = await response.text();
      const data = parseJson(raw);

      if (response.status === 402 || response.status === 429) {
        throw new RateLimitError(
          response.status,
          data?.error?.message || 'Provider rate limit reached',
        );
      }

      if (!response.ok) {
        throw new Error(
          data?.error?.message ||
            `Provider returned HTTP ${response.status}: ${raw.slice(0, 300)}`,
        );
      }

      if (data?.error) {
        throw new Error(data.error.message || data.error.type || 'Provider error');
      }

      const content = data?.choices?.[0]?.message?.content;

      if (typeof content === 'string') {
        return content.trim();
      }

      if (Array.isArray(content)) {
        return content
          .map((part) => (part?.type === 'text' ? part.text ?? '' : ''))
          .join('')
          .trim();
      }

      return '';
    } finally {
      clearTimeout(timeout);
    }
  }
}

function parseJson(value: string): CompletionResponse | null {
  try {
    return JSON.parse(value) as CompletionResponse;
  } catch {
    return null;
  }
}
