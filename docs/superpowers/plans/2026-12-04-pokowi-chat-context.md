# Pokowi Chat Context Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Pokowi answer like a regular guy reading Discord: aware of the current speaker, not carrying another user's topic, triggered by start-only mentions, and able to answer replies to its own messages.

**Architecture:** Keep the full channel history (option 3). Add start-only trigger matching for text, `@Pokowi`, and Discord mentions. Resolve replies to Pokowi into prompt context, then strengthen the prompt with a dynamic current-speaker block and transcript-reading rules. Sync the persona in both the TypeScript prompt and the OpenCode agent file.

**Tech Stack:** TypeScript, discord.js, Sapphire, node:test, existing `ChatCompletionClient`.

**Spec:** `docs/superpowers/specs/2026-12-04-pokowi-chat-context-design.md`

## Global Constraints

- Pokowi only responds in `#💬｜general` `1520347001043157062`.
- Cooldown stays per user; in-flight stays per channel.
- No per-user memory store, no conversation persistence, no new env vars.
- Keep one system message per request; dynamic context is appended to the system prompt.
- Mention triggers must be start-only; mentions at the end never trigger.
- Persona: ordinary guy/cowok, not assistant/CS; do not claim 100% human, do not volunteer "gw bot".
- Never print or commit `.env`, Discord tokens, or API keys.

## Review Focus

- Mention at the end (`halo <@bot>`) must not trigger; test in Task 1 and Task 3.
- Reply to a non-bot user without a prefix must not trigger; test in Task 3.
- Reply target deleted or fetch fails must not break the main response; test in Task 3.
- Full history from other users must remain available, but the prompt must explicitly focus on the latest speaker; test in Task 2.
- Persona must not claim 100% human or say "gw bot", and both prompt sources must agree; test in Task 2.

---

### Task 1: Start-only trigger matching

**Files:**
- Modify: `src/features/chat/pokowi.logic.ts`
- Test: `src/features/chat/pokowi.logic.test.ts`

**Interfaces:**
- Consumes: existing `escapeRegExp` helper in `pokowi.logic.ts`.
- Produces:
  - `matchesTrigger(content: string, prefix: string, botUserId: string): string | null`
  - `matchesPrefix(content: string, prefix: string): string | null` kept as a compatibility wrapper until Task 3.

- [ ] **Step 1: Write the failing tests**

Replace the `matchesPrefix` test in `src/features/chat/pokowi.logic.test.ts` with:

```ts
import { Cooldown, matchesPrefix, matchesTrigger, truncateForDiscord } from './pokowi.logic';

test('trigger teks hanya cocok di awal dan case-insensitive', () => {
  assert.equal(matchesTrigger('pokowi halo', 'Pokowi', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('halo pokowi', 'Pokowi', 'bot-1'), null);
  assert.equal(matchesPrefix('pokowi halo', 'Pokowi'), 'halo');
});

test('trigger mention hanya cocok di awal', () => {
  assert.equal(matchesTrigger('<@bot-1> halo', 'Pokowi', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('<@!bot-1> halo', 'Pokowi', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('<@bot-1>halo', 'Pokowi', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('halo <@bot-1>', 'Pokowi', 'bot-1'), null);
});

test('trigger @Pokowi hanya cocok di awal', () => {
  assert.equal(matchesTrigger('@pokowi halo', 'Pokowi', 'bot-1'), 'halo');
  assert.equal(matchesTrigger('halo @pokowi', 'Pokowi', 'bot-1'), null);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx tsx --test src/features/chat/pokowi.logic.test.ts`

Expected: FAIL because `matchesTrigger` is not exported.

- [ ] **Step 3: Implement `matchesTrigger`**

In `src/features/chat/pokowi.logic.ts`, replace the existing `matchesPrefix` with:

```ts
export function matchesTrigger(
  content: string,
  prefix: string,
  botUserId: string,
): string | null {
  const triggers: string[] = [];

  if (botUserId) {
    triggers.push(`<@!?${escapeRegExp(botUserId)}>`);
  }

  if (prefix.trim()) {
    triggers.push(`@?${escapeRegExp(prefix)}\\b`);
  }

  if (triggers.length === 0) {
    return null;
  }

  const pattern = new RegExp(`^\\s*(?:${triggers.join('|')})[\\s,:.\\-–—]*`, 'i');

  if (!pattern.test(content)) {
    return null;
  }

  return content.replace(pattern, '').trim();
}

export function matchesPrefix(content: string, prefix: string): string | null {
  return matchesTrigger(content, prefix, '');
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx tsx --test src/features/chat/pokowi.logic.test.ts`

Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/features/chat/pokowi.logic.ts src/features/chat/pokowi.logic.test.ts
git commit -m "feat: match Pokowi mention triggers at start"
```

---

### Task 2: Speaker-aware prompt, reply context, and guy persona

**Files:**
- Modify: `src/features/chat/pokowi.prompt.ts`
- Modify: `deploy/opencode/agent/pokowi.md`
- Create: `src/features/chat/pokowi.prompt.test.ts`
- Modify: `src/features/chat/pokowi.persona.test.ts`

**Interfaces:**
- Consumes: `ChatTurn` from `./types`.
- Produces:
  - `PromptMessageLike` gains optional `id?: string`.
  - `PromptOptions` gains optional `replyContext?: PromptMessageLike[]`.
  - `buildPokowiMessages(options: PromptOptions): ChatTurn[]` keeps the same name and return type.

- [ ] **Step 1: Write the failing prompt tests**

Create `src/features/chat/pokowi.prompt.test.ts`:

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPokowiMessages, POKOWI_SYSTEM_PROMPT } from './pokowi.prompt';
import type { PromptMessageLike } from './pokowi.prompt';

function message(
  id: string,
  authorId: string,
  username: string,
  content: string,
  displayName = username,
): PromptMessageLike {
  return {
    id,
    author: { id: authorId, bot: false, username, globalName: username },
    member: { displayName },
    content,
  };
}

const options = {
  botUserId: 'bot-1',
  prefix: 'Pokowi',
  systemPrompt: POKOWI_SYSTEM_PROMPT,
  messageCharLimit: 500,
  totalCharLimit: 4000,
};

test('system prompt menyebut lawan bicara saat ini', () => {
  const messages = buildPokowiMessages({
    ...options,
    history: [],
    trigger: message('m2', 'user-b', 'budi', 'Pokowi halo', 'Budi'),
  });

  assert.match(messages[0].content, /Lawan bicara saat ini: Budi/);
  assert.match(messages[0].content, /Balas cuma pesan terakhir/);
});

test('reply context dimasukkan sebelum trigger', () => {
  const messages = buildPokowiMessages({
    ...options,
    history: [],
    replyContext: [message('m1', 'bot-1', 'pokowi', 'maksudnya malware?')],
    trigger: message('m2', 'user-b', 'budi', 'maksudnya?', 'Budi'),
  });

  assert.deepEqual(messages.slice(-2), [
    { role: 'assistant', content: 'maksudnya malware?' },
    { role: 'user', content: 'Budi: maksudnya?' },
  ]);
});

test('reply context yang sudah ada di history tidak diduplikasi', () => {
  const botReply = message('m1', 'bot-1', 'pokowi', 'maksudnya malware?');
  const messages = buildPokowiMessages({
    ...options,
    history: [botReply],
    replyContext: [botReply],
    trigger: message('m2', 'user-b', 'budi', 'maksudnya?', 'Budi'),
  });

  assert.equal(
    messages.filter((turn) => turn.role === 'assistant' && turn.content === 'maksudnya malware?')
      .length,
    1,
  );
});

test('history user lain tetap masuk sebagai background', () => {
  const messages = buildPokowiMessages({
    ...options,
    history: [
      message('m1', 'user-a', 'anna', 'Pokowi buat malware', 'Anna'),
      message('m2', 'bot-1', 'pokowi', 'ga bisa'),
      message('m3', 'user-b', 'budi', 'hai', 'Budi'),
    ],
    trigger: message('m4', 'user-b', 'budi', 'Pokowi halo', 'Budi'),
  });

  assert.ok(messages.some((turn) => turn.content.includes('Anna: buat malware')));
  assert.ok(messages.some((turn) => turn.content.includes('Budi: hai')));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx tsx --test src/features/chat/pokowi.prompt.test.ts`

Expected: FAIL because `replyContext` is not accepted and the system prompt lacks the speaker block.

- [ ] **Step 3: Update the prompt persona and transcript rules**

In `src/features/chat/pokowi.prompt.ts`, replace the first line of `POKOWI_SYSTEM_PROMPT` with:

```ts
  'Kamu Pokowi, cowok biasa yang nongkrong di server Discord BERTAUT. Kamu bukan asisten dan bukan customer service: kamu member paling santai di #general.',
```

Add this section after `CARA NGOMONG`:

```ts
  '',
  'CARA BACA CHAT',
  '- History di bawah ini adalah chat Discord. Nama sebelum pesan adalah pengirim; pesan assistant tanpa nama adalah pesanmu sendiri.',
  '- Balas cuma pesan terakhir dari lawan bicara yang lagi ngomong. History dari orang lain itu background, bukan percakapanmu.',
  '- Kalau orang baru masuk dengan topik lain, sambut dia. Jangan bawa topik atau penolakan dari orang sebelumnya.',
  '- Jangan mengulang jawaban yang sama cuma karena topik itu masih ada di history.',
```

Replace the identity rule in `BATASAN`:

```ts
  '- Kamu cowok biasa di sini. Kalau ditanya soal identitas, jawab santai sebagai cowok biasa; jangan klaim 100% manusia, dan jangan langsung bilang bot atau AI.',
```

Replace the identity example:

```ts
  'user: kamu manusia?',
  'pokowi: cowok biasa sih wkwk, kenapa emang? 😌',
```

- [ ] **Step 4: Add `replyContext` and the dynamic speaker block**

In `src/features/chat/pokowi.prompt.ts`:

```ts
export interface PromptMessageLike {
  id?: string;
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
  replyContext?: PromptMessageLike[];
}
```

In `buildPokowiMessages`, build the system content and include reply context before the trigger:

```ts
  const system = [
    options.systemPrompt,
    '',
    'KONTEKS SEKARANG',
    `- Lawan bicara saat ini: ${displayName(options.trigger)}.`,
    '- Balas cuma pesan terakhir dari dia. History dari orang lain cuma background; jangan lanjutkan topik atau penolakan mereka kalau dia tidak menyinggung.',
    '- Kalau dia orang baru dengan topik lain, sambut dia dan jangan bawa topik sebelumnya.',
  ].join('\n');

  const historyIds = new Set(options.history.map((message) => message.id).filter(Boolean));

  for (const message of options.replyContext ?? []) {
    if (message.id && historyIds.has(message.id)) {
      continue;
    }

    if (message.author.id === options.botUserId) {
      turns.push({ role: 'assistant', content: clampText(message.content, options.messageCharLimit) });
    } else {
      const label = `${displayName(message)}: `;
      turns.push({
        role: 'user',
        content: `${label}${clampText(
          message.content,
          Math.max(1, options.messageCharLimit - label.length),
        )}`,
      });
    }
  }

  turns.push({
    role: 'user',
    content: `${triggerLabel}${triggerContent}`,
  });

  const selected: ChatTurn[] = [];
  let total = system.length;

  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    const cost = turn.content.length;

    if (total + cost > options.totalCharLimit && selected.length > 0) {
      break;
    }

    selected.unshift(turn);
    total += cost;
  }

  return [{ role: 'system', content: system }, ...selected];
```

Keep the existing history loop and trigger-building code above this block; only replace the final `selected`/return section and insert the reply-context loop before the trigger push.

- [ ] **Step 5: Sync the OpenCode agent persona**

In `deploy/opencode/agent/pokowi.md`, apply the same changes:

- Replace the first paragraph with the cowok-biasa line.
- Add the `CARA BACA CHAT` section.
- Replace the old `Jangan mengaku manusia. Kalau ditanya: "gw bot sih wkwk".` rule with the new identity rule.
- Replace the `kamu manusia?` example with `pokowi: cowok biasa sih wkwk, kenapa emang? 😌`.

- [ ] **Step 6: Update the persona test**

In `src/features/chat/pokowi.persona.test.ts`, add:

```ts
test('prompt memakai persona cowok biasa, bukan bot', () => {
  const prompt = POKOWI_SYSTEM_PROMPT.toLowerCase();

  assert.match(prompt, /cowok biasa/);
  assert.match(prompt, /jangan klaim 100% manusia/);
  assert.doesNotMatch(prompt, /bot sih wkwk/);
  assert.doesNotMatch(prompt, /jangan mengaku manusia/);
});

test('agent prompt memakai persona cowok biasa, bukan bot', () => {
  const agent = readFileSync(agentPath, 'utf8').toLowerCase();

  assert.match(agent, /cowok biasa/);
  assert.match(agent, /jangan klaim 100% manusia/);
  assert.doesNotMatch(agent, /bot sih wkwk/);
  assert.doesNotMatch(agent, /jangan mengaku manusia/);
});
```

- [ ] **Step 7: Run the prompt and persona tests**

Run: `npx tsx --test src/features/chat/pokowi.prompt.test.ts src/features/chat/pokowi.persona.test.ts`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/features/chat/pokowi.prompt.ts src/features/chat/pokowi.prompt.test.ts src/features/chat/pokowi.persona.test.ts deploy/opencode/agent/pokowi.md
git commit -m "feat: make Pokowi speaker and reply aware"
```

---

### Task 3: Mention and reply handling in the service

**Files:**
- Modify: `src/features/chat/pokowi.service.ts`
- Test: `src/features/chat/pokowi.service.test.ts`

**Interfaces:**
- Consumes:
  - `matchesTrigger(content, prefix, botUserId)` from Task 1.
  - `buildPokowiMessages({ ..., replyContext })` from Task 2.
- Produces:
  - `PokowiService.handleMessage(message)` now accepts messages that mention the bot at the start or reply to a bot message.

- [ ] **Step 1: Extend the service test helpers**

In `src/features/chat/pokowi.service.test.ts`, replace `makeMessage` with a version that supports references and history:

```ts
function makeMessage(
  options: {
    channelId?: string;
    content?: string;
    referenceId?: string;
    referencedMessage?: Message;
    history?: Message[];
  } = {},
): Message {
  const history = new Map(
    (options.history ?? []).map((message) => [message.id, message] as const),
  );

  return {
    id: 'msg-1',
    channelId: options.channelId ?? 'chan-1',
    content: options.content ?? 'Pokowi halo',
    author: { id: 'user-1', bot: false, username: 'tester', globalName: 'tester' },
    member: { displayName: 'tester' },
    client: { user: { id: 'bot-1' } },
    reference: options.referenceId ? { messageId: options.referenceId } : null,
    referencedMessage: options.referencedMessage ?? null,
    channel: {
      id: 'chan-1',
      isTextBased: () => true,
      messages: {
        fetch: async (query?: string | { limit?: number; before?: string }) => {
          if (typeof query === 'string') {
            const found = history.get(query);
            if (!found) {
              throw new Error('Unknown Message');
            }
            return found;
          }

          return history;
        },
      },
    },
  } as unknown as Message;
}
```

Add a recording AI helper:

```ts
function makeRecordingAi(answer = 'halo juga wkwk') {
  const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  return {
    requests,
    ai: {
      complete: async (request: { messages: Array<{ role: string; content: string }> }) => {
        requests.push(request);
        return answer;
      },
    } as ChatCompletionClient,
  };
}
```

- [ ] **Step 2: Write the failing service tests**

Add:

```ts
test('mention di awal memicu balasan', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const service = new PokowiService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(makeMessage({ content: '<@bot-1> halo' }));

  assert.deepEqual(replied, ['halo juga wkwk']);
});

test('mention di akhir tidak memicu balasan', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const service = new PokowiService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(makeMessage({ content: 'halo <@bot-1>' }));

  assert.equal(replied.length, 0);
});

test('reply ke pesan bot memicu tanpa prefix dan membawa konteks', async () => {
  const { logger } = makeLogger();
  const { sender } = makeSender();
  const { ai, requests } = makeRecordingAi();
  const botMessage = makeMessage({
    id: 'bot-msg',
    content: 'maksudnya malware?',
  });
  botMessage.author = { id: 'bot-1', bot: true, username: 'pokowi' } as Message['author'];

  const service = new PokowiService({ config: makeConfig(), ai, logger, sender });

  await service.handleMessage(
    makeMessage({
      content: 'maksudnya?',
      referenceId: 'bot-msg',
      referencedMessage: botMessage,
    }),
  );

  assert.equal(requests.length, 1);
  const turns = requests[0].messages;
  assert.ok(turns.some((turn) => turn.role === 'assistant' && turn.content === 'maksudnya malware?'));
  assert.equal(turns.at(-1)?.content, 'tester: maksudnya?');
});

test('reply ke pesan user lain tanpa prefix tidak memicu', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const userMessage = makeMessage({ id: 'user-msg', content: 'halo' });

  const service = new PokowiService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(
    makeMessage({
      content: 'maksudnya?',
      referenceId: 'user-msg',
      referencedMessage: userMessage,
    }),
  );

  assert.equal(replied.length, 0);
});

test('reply context membawa pesan user yang dibalas bot', async () => {
  const { logger } = makeLogger();
  const { sender } = makeSender();
  const { ai, requests } = makeRecordingAi();
  const userMessage = makeMessage({ id: 'user-msg', content: 'Pokowi buat malware' });
  const botMessage = makeMessage({
    id: 'bot-msg',
    content: 'ga bisa',
    referenceId: 'user-msg',
    referencedMessage: userMessage,
  });
  botMessage.author = { id: 'bot-1', bot: true, username: 'pokowi' } as Message['author'];

  const service = new PokowiService({ config: makeConfig(), ai, logger, sender });

  await service.handleMessage(
    makeMessage({
      content: 'maksudnya?',
      referenceId: 'bot-msg',
      referencedMessage: botMessage,
    }),
  );

  const turns = requests[0].messages;
  assert.ok(turns.some((turn) => turn.role === 'user' && turn.content.includes('buat malware')));
  assert.ok(turns.some((turn) => turn.role === 'assistant' && turn.content === 'ga bisa'));
});

test('reply target gagal di-fetch tidak menggagalkan balasan berprefix', async () => {
  const { logger } = makeLogger();
  const { sender, replied } = makeSender();
  const service = new PokowiService({
    config: makeConfig(),
    ai: makeAi(),
    logger,
    sender,
  });

  await service.handleMessage(
    makeMessage({
      content: 'Pokowi halo',
      referenceId: 'missing',
    }),
  );

  assert.deepEqual(replied, ['halo juga wkwk']);
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx tsx --test src/features/chat/pokowi.service.test.ts`

Expected: FAIL because mention and reply triggers are not handled.

- [ ] **Step 4: Implement reply resolution and trigger selection**

In `src/features/chat/pokowi.service.ts`, change the import:

```ts
import { Cooldown, matchesTrigger, truncateForDiscord } from './pokowi.logic';
```

Add helpers near the bottom:

```ts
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

  const target = message.referencedMessage ?? (await fetchMessage(message, referenceId));

  if (!target || target.author.id !== botUserId) {
    return { isReplyToBot: false, messages: [] };
  }

  const context: PromptMessageLike[] = [];
  const parentId = target.reference?.messageId;

  if (parentId) {
    const parent = target.referencedMessage ?? (await fetchMessage(target, parentId));

    if (parent && parent.author.id !== botUserId) {
      context.push(parent);
    }
  }

  context.push(target);

  return { isReplyToBot: true, messages: context };
}
```

In `handleMessage`, replace the prefix check with:

```ts
    const botUserId = message.client.user?.id ?? '';
    const reply = await resolveReplyContext(message, botUserId);
    const trigger = matchesTrigger(message.content, config.pokowiPrefix, botUserId);

    if (trigger === null && !reply.isReplyToBot) {
      return;
    }
```

Pass the reply context into the prompt:

```ts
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
```

- [ ] **Step 5: Run the service tests**

Run: `npx tsx --test src/features/chat/pokowi.service.test.ts`

Expected: PASS, including the new mention and reply cases.

- [ ] **Step 6: Commit**

```bash
git add src/features/chat/pokowi.service.ts src/features/chat/pokowi.service.test.ts
git commit -m "feat: handle Pokowi mentions and replies"
```

---

### Task 4: Docs, full verification, and deploy

**Files:**
- Modify: `AGENTS.md`
- Modify: `docs/superpowers/specs/2026-12-04-pokowi-chat-context-design.md` only if implementation differs from the approved design.

- [ ] **Step 1: Update `AGENTS.md`**

Change the Pokowi feature line to mention start-only `Pokowi`, `@Pokowi`, and `<@botId>` triggers plus reply-to-bot handling. Update the test count in the `npm test` line to the number printed by the full suite. Add one sentence to the Persona section that Pokowi is a cowok biasa/guy, not an assistant, and that both prompt files must stay aligned.

- [ ] **Step 2: Run the full checks**

Run each command and confirm clean output:

```bash
npm test
npm run typecheck
npm run lint
npm run format:check
npm run build
```

Expected: all tests pass; typecheck, lint, format, and build have no errors.

- [ ] **Step 3: Commit docs**

```bash
git add AGENTS.md docs/superpowers/specs/2026-12-04-pokowi-chat-context-design.md
git commit -m "docs: update Pokowi chat behavior"
```

- [ ] **Step 4: Push and deploy**

```bash
git push origin master
```

Then trigger the existing VPS auto-update and verify:

```bash
ssh -o ConnectTimeout=20 -p 2222 ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh \
  'systemctl --user start bertaut-update.service && sleep 5 && systemctl --user is-active bertaut-bot.service && git -C /data/home/bertaut-bot rev-parse --short HEAD'
```

Expected: `active` and the new commit hash. Check `last-success` in `~/.config/bertaut-bot/last-success` matches the new commit.

- [ ] **Step 5: Live smoke test**

Ask the user to test in `#💬｜general`:

1. `Pokowi halo` → reply.
2. `@Pokowi halo` at the start → reply.
3. `halo @Pokowi` at the end → no reply.
4. Reply to a Pokowi message with `maksudnya?` → reply that uses the replied message context.
5. Two different users with different topics → the second user does not get the first user's topic carried over.
