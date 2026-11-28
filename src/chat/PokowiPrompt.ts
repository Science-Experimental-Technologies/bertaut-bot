export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatTurn {
  role: ChatRole;
  content: string;
}

export interface PromptMessageLike {
  author: {
    id: string;
    bot: boolean;
    username: string;
    globalName?: string | null;
  };
  member?: {
    displayName?: string | null;
  } | null;
  content: string;
}

export interface PromptOptions {
  history: PromptMessageLike[];
  trigger: PromptMessageLike;
  botUserId: string;
  prefix: string;
  systemPrompt: string;
  messageCharLimit: number;
  totalCharLimit: number;
}

const PREFIX_PATTERN = (prefix: string) =>
  new RegExp(`^\\s*${escapeRegExp(prefix)}\\b[\\s,:.\\-–—]*`, 'i');

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clampText(value: string, limit: number): string {
  const text = value.replace(/\r\n/g, '\n').trim();

  if (text.length <= limit) {
    return text;
  }

  return `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`;
}

function displayName(message: PromptMessageLike): string {
  return (
    message.member?.displayName?.trim() ||
    message.author.globalName?.trim() ||
    message.author.username
  );
}

function stripPrefix(content: string, prefix: string): string {
  return content.replace(PREFIX_PATTERN(prefix), '').trim();
}

export function buildPokowiMessages(options: PromptOptions): ChatTurn[] {
  const turns: ChatTurn[] = [];

  for (const message of options.history) {
    if (message.author.id === options.botUserId) {
      const content = clampText(message.content, options.messageCharLimit);

      if (content) {
        turns.push({ role: 'assistant', content });
      }

      continue;
    }

    const label = `${displayName(message)}: `;
    const content = clampText(
      message.content,
      Math.max(1, options.messageCharLimit - label.length),
    );

    if (content) {
      turns.push({ role: 'user', content: `${label}${content}` });
    }
  }

  const triggerLabel = `${displayName(options.trigger)}: `;
  const triggerContent =
    clampText(
      stripPrefix(options.trigger.content, options.prefix),
      Math.max(1, options.messageCharLimit - triggerLabel.length),
    ) || 'Halo Pokowi';

  turns.push({
    role: 'user',
    content: `${triggerLabel}${triggerContent}`,
  });

  const selected: ChatTurn[] = [];
  let total = options.systemPrompt.length;

  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    const cost = turn.content.length;

    if (total + cost > options.totalCharLimit && selected.length > 0) {
      break;
    }

    selected.unshift(turn);
    total += cost;
  }

  return [{ role: 'system', content: options.systemPrompt }, ...selected];
}
