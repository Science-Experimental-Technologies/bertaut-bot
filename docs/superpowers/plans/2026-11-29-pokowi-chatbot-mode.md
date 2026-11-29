# Pokowi Chatbot Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Pokowi a plain chatbot: OpenCode runs with a tool-free agent, MCP disabled, secrets scrubbed from the child environment, and Pollinations as automatic fallback on rate limit.

**Architecture:** A versioned agent file disables every tool name; `OpenCodeCliClient` sends `--agent`, injects `OPENCODE_CONFIG_CONTENT` to disable the Instabox MCP servers, and strips `DISCORD_*`/`POKOWI_*` from the child env. A `FallbackChatClient` wraps the OpenCode client and delegates to Pollinations only on `RateLimitError`.

**Tech Stack:** TypeScript, Node 22, `node:test`, systemd user unit, OpenCode CLI 2.4.2, Pollinations OpenAI-compatible endpoint.

**Spec:** `docs/superpowers/specs/2026-11-29-pokowi-chatbot-mode-design.md`

## Global Constraints

- Never print or commit `.env`, OAuth tokens, or credentials.
- Only one Discord bot instance may run at a time; the local bot (PID 17696) must stay stopped while the VPS service runs.
- Pokowi only answers in `#💬｜general` (`1520347001043157062`) with prefix `Pokowi`, 10 s cooldown; never touch `▸ bisik i` (`1520347110849908827`).
- No new runtime dependencies.
- `npm test`, `npm run typecheck`, `npm run build` must pass after every task.
- Remote scripts are written locally, `scp`-ed, then `sed -i "s/\r$//"` before running.
- Do not re-scan public proxies, rotate WARP, or install Tor; that caused the Instabox abuse lock.

## Review Focus

- A prompt asking for `.env` content must produce no file read, no shell run, and no tool event in the JSONL stream.
- `DISCORD_TOKEN` must never appear in the child process environment.
- A rate-limited OpenCode call must produce exactly one reply (from Pollinations), never two and never silence.
- An empty `POKOWI_OPENCODE_PROXY` on the VPS must mean "no proxy", not the dead `127.0.0.1:41987`.
- A missing agent file must fail loudly in `setup.sh --check`, not silently degrade to the `build` agent.

---

### Task 1: FallbackChatClient

**Files:**
- Create: `src/chat/FallbackChatClient.ts`
- Test: `src/chat/FallbackChatClient.test.ts`

**Interfaces:**
- Consumes: `ChatCompletionClient`, `CompletionRequest`, `RateLimitError` from `./OpenAICompatibleClient`.
- Produces: `new FallbackChatClient(primary: ChatCompletionClient, fallback: ChatCompletionClient, fallbackModel: string)` implementing `ChatCompletionClient`.

- [ ] **Step 1: Write the failing test**

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { FallbackChatClient } from './FallbackChatClient';
import { ChatCompletionClient, CompletionRequest, RateLimitError } from './OpenAICompatibleClient';

const request: CompletionRequest = {
  model: 'opencode/mimo-v2.6-flash-free',
  messages: [{ role: 'user', content: 'Halo' }],
  maxTokens: 100,
  temperature: 0.8,
};

function stub(answer: string | Error, seen: string[]): ChatCompletionClient {
  return {
    async complete(req) {
      seen.push(req.model);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

test('uses the primary answer when it succeeds', async () => {
  const seen: string[] = [];
  const client = new FallbackChatClient(stub('utama', seen), stub('cadangan', seen), 'openai-fast');
  assert.equal(await client.complete(request), 'utama');
  assert.deepEqual(seen, ['opencode/mimo-v2.6-flash-free']);
});

test('falls back to the fallback model on RateLimitError', async () => {
  const seen: string[] = [];
  const client = new FallbackChatClient(
    stub(new RateLimitError(429, 'limit'), seen),
    stub('cadangan', seen),
    'openai-fast',
  );
  assert.equal(await client.complete(request), 'cadangan');
  assert.deepEqual(seen, ['opencode/mimo-v2.6-flash-free', 'openai-fast']);
});

test('rethrows non-rate-limit errors without calling the fallback', async () => {
  const seen: string[] = [];
  const client = new FallbackChatClient(
    stub(new Error('boom'), seen),
    stub('cadangan', seen),
    'openai-fast',
  );
  await assert.rejects(client.complete(request), /boom/);
  assert.deepEqual(seen, ['opencode/mimo-v2.6-flash-free']);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module './FallbackChatClient'`.

- [ ] **Step 3: Implement `src/chat/FallbackChatClient.ts`**

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS, 3 new tests.

- [ ] **Step 5: Commit**

```bash
git add src/chat/FallbackChatClient.ts src/chat/FallbackChatClient.test.ts
git commit -m "feat(chat): fall back to pollinations on rate limit"
```

---

### Task 2: Tool-free OpenCode spawn

**Files:**
- Modify: `src/chat/OpenCodeCliClient.ts` (options, args, env)
- Modify: `src/chat/test-fixtures/fake-opencode.cjs` (add `probe` mode)
- Test: `src/chat/OpenCodeCliClient.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `OpenCodeCliClientOptions.agent?: string`; child env always contains `OPENCODE_CONFIG_CONTENT` with `mcp.instabox.enabled` and `mcp.open-computer-use.enabled` set to `false`, and never contains `DISCORD_*` or `POKOWI_*`.

- [ ] **Step 1: Write the failing tests**

Append to `src/chat/OpenCodeCliClient.test.ts`:

```ts
test('runs the tool-free agent and scrubs secrets from the child env', async () => {
  const client = new OpenCodeCliClient({
    bin: process.execPath,
    binArgs: [fixture],
    agent: 'pokowi',
    env: { FAKE_OPENCODE_MODE: 'probe', DISCORD_TOKEN: 'rahasia', POKOWI_API_KEY: 'kunci' },
    timeoutMs: 10_000,
  });

  const probe = JSON.parse(await client.complete(request)) as {
    argv: string[];
    discord: string;
    pokowi: string;
    config: string;
  };

  assert.ok(probe.argv.includes('--agent'));
  assert.equal(probe.argv[probe.argv.indexOf('--agent') + 1], 'pokowi');
  assert.equal(probe.discord, 'unset');
  assert.equal(probe.pokowi, 'unset');

  const config = JSON.parse(probe.config) as {
    mcp: Record<string, { enabled: boolean }>;
  };
  assert.equal(config.mcp.instabox.enabled, false);
  assert.equal(config.mcp['open-computer-use'].enabled, false);
});
```

Add to `src/chat/test-fixtures/fake-opencode.cjs` before the `mode === 'limit'` branch:

```js
  if (mode === 'probe') {
    process.stdout.write(
      `${JSON.stringify({
        type: 'text',
        sessionID: 'ses_fake123',
        part: {
          type: 'text',
          text: JSON.stringify({
            argv: process.argv.slice(2),
            discord: process.env.DISCORD_TOKEN || 'unset',
            pokowi: process.env.POKOWI_API_KEY || 'unset',
            config: process.env.OPENCODE_CONFIG_CONTENT || 'unset',
          }),
        },
      })}\n`,
    );
    return;
  }
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — `probe.argv` has no `--agent`, and `probe.discord` is `rahasia`.

- [ ] **Step 3: Implement in `src/chat/OpenCodeCliClient.ts`**

Add to `OpenCodeCliClientOptions`:

```ts
  agent?: string;
```

Add a module constant near the imports:

```ts
const DISABLED_MCP_SERVERS = ['instabox', 'open-computer-use'];
```

Insert `--agent` into `args` after `'json'`:

```ts
    const args = [
      ...(this.options.binArgs ?? []),
      'run',
      '--format',
      'json',
      ...(this.options.agent ? ['--agent', this.options.agent] : []),
      '-m',
      request.model,
    ];
```

After the env merge, before the proxy block, add:

```ts
    for (const key of Object.keys(env)) {
      if (key.startsWith('DISCORD_') || key.startsWith('POKOWI_')) {
        delete env[key];
      }
    }

    env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
      mcp: Object.fromEntries(DISABLED_MCP_SERVERS.map((name) => [name, { enabled: false }])),
    });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test && npm run typecheck`
Expected: PASS, 5 tests in `OpenCodeCliClient.test.ts` (4 existing + 1 new).

- [ ] **Step 5: Commit**

```bash
git add src/chat/OpenCodeCliClient.ts src/chat/OpenCodeCliClient.test.ts src/chat/test-fixtures/fake-opencode.cjs
git commit -m "feat(chat): run opencode with tool-free agent and scrubbed env"
```

---

### Task 3: Config and wiring

**Files:**
- Modify: `src/config/BotConfig.ts:41-102`
- Modify: `src/core/BertautBot.ts:67-74`

**Interfaces:**
- Consumes: `FallbackChatClient` (Task 1), `OpenCodeCliClientOptions.agent` (Task 2).
- Produces: `BotConfig.pokowiOpenCodeAgent: string`, `BotConfig.pokowiFallbackProvider: 'pollinations' | 'none'`, `BotConfig.pokowiFallbackModel: string`; empty `POKOWI_OPENCODE_PROXY` yields `''`.

- [ ] **Step 1: Add fields to `BotConfig`**

Add to the readonly field block:

```ts
  readonly pokowiOpenCodeAgent: string;
  readonly pokowiFallbackProvider: 'pollinations' | 'none';
  readonly pokowiFallbackModel: string;
```

Replace the proxy assignment with:

```ts
    const proxyRaw = env.POKOWI_OPENCODE_PROXY;
    this.pokowiOpenCodeProxy =
      proxyRaw === undefined ? 'http://127.0.0.1:41987' : proxyRaw.trim();
```

Add after it:

```ts
    this.pokowiOpenCodeAgent = env.POKOWI_OPENCODE_AGENT?.trim() || 'pokowi';
    this.pokowiFallbackProvider =
      (env.POKOWI_FALLBACK_PROVIDER ?? '').trim().toLowerCase() === 'none'
        ? 'none'
        : 'pollinations';
    this.pokowiFallbackModel = env.POKOWI_FALLBACK_MODEL?.trim() || 'openai-fast';
```

- [ ] **Step 2: Wire the clients in `BertautBot`**

Replace the `ai` assignment:

```ts
    const openCode = new OpenCodeCliClient({
      bin: config.pokowiOpenCodeBin,
      proxyUrl: config.pokowiOpenCodeProxy || undefined,
      timeoutMs: config.pokowiOpenCodeTimeoutMs,
      agent: config.pokowiOpenCodeAgent,
    });
    const pollinations = new OpenAICompatibleClient(config.pokowiApiUrl, config.pokowiApiKey);

    const ai: ChatCompletionClient =
      config.pokowiProvider === 'opencode'
        ? config.pokowiFallbackProvider === 'pollinations'
          ? new FallbackChatClient(openCode, pollinations, config.pokowiFallbackModel)
          : openCode
        : pollinations;
```

Add imports for `FallbackChatClient`.

- [ ] **Step 3: Verify**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add src/config/BotConfig.ts src/core/BertautBot.ts
git commit -m "feat(config): agent name, fallback provider, empty proxy means direct"
```

---

### Task 4: Ship the agent file and install it

**Files:**
- Create: `deploy/opencode/agent/pokowi.md`
- Modify: `setup.sh` (`install_opencode_agent`, call it from `install_opencode`, extend `check`)

**Interfaces:**
- Consumes: `APP_DIR`, `$HOME`.
- Produces: `$HOME/.config/opencode/agent/pokowi.md` identical to the repo file.

- [ ] **Step 1: Create `deploy/opencode/agent/pokowi.md`**

```markdown
---
description: Pokowi Discord chat - text only, no tools
mode: primary
steps: 1
tools:
  "*": false
  shell: false
  bash: false
  execute: false
  read: false
  write: false
  edit: false
  patch: false
  grep: false
  glob: false
  list: false
  task: false
  subagent: false
  skill: false
  todowrite: false
  question: false
  webfetch: false
  websearch: false
  browser: false
  lsp: false
---
Kamu Pokowi, asisten chat di server Discord BERTAUT. Balas dalam bahasa yang dipakai lawan bicara, ringkas dan ramah. Kamu tidak punya tool: jangan pernah mengaku bisa membaca file, menjalankan perintah, atau membuka internet.
```

- [ ] **Step 2: Add `install_opencode_agent` to `setup.sh`**

```bash
install_opencode_agent() {
  local src="$APP_DIR/deploy/opencode/agent/pokowi.md"
  local dst="$HOME/.config/opencode/agent/pokowi.md"

  if [ ! -f "$src" ]; then
    warn "agent file missing in repo: $src"; return 1
  fi

  mkdir -p "$(dirname "$dst")"
  if cmp -s "$src" "$dst"; then
    log "OpenCode agent pokowi sudah terpasang"
  else
    cp "$src" "$dst"
    log "OpenCode agent pokowi dipasang di $dst"
  fi
}
```

Call `install_opencode_agent` at the end of `install_opencode`, after the login warning.

- [ ] **Step 3: Extend `check()`**

Inside the `provider = opencode` branch, after the auth warning:

```bash
      if [ ! -f "$HOME/.config/opencode/agent/pokowi.md" ]; then
        warn "OpenCode agent pokowi belum terpasang; jalankan ./setup.sh --with-opencode"; rc=1
      fi
```

- [ ] **Step 4: Verify**

Run: `bash -n setup.sh`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add deploy/opencode/agent/pokowi.md setup.sh
git commit -m "feat(setup): install tool-free pokowi agent"
```

---

### Task 5: Document the chatbot mode

**Files:**
- Modify: `.env.example:38-43`
- Modify: `DEPLOY.md` (provider section)

**Interfaces:**
- Consumes: nothing.
- Produces: docs only.

- [ ] **Step 1: Update `.env.example`**

```env
# Provider: pollinations | opencode
# opencode requires a logged-in account: opencode auth login opencode --method device
POKOWI_PROVIDER=pollinations
# Used when POKOWI_PROVIDER=opencode
POKOWI_OPENCODE_BIN=opencode
# Leave empty on a VPS. Only set this on the local PC that runs openhop.
POKOWI_OPENCODE_PROXY=
# Tool-free agent installed by ./setup.sh --with-opencode
POKOWI_OPENCODE_AGENT=pokowi
POKOWI_OPENCODE_TIMEOUT_MS=180000
# Fallback when OpenCode hits the free-tier limit: pollinations | none
POKOWI_FALLBACK_PROVIDER=pollinations
POKOWI_FALLBACK_MODEL=openai-fast
```

- [ ] **Step 2: Add a "Mode chatbot" section to `DEPLOY.md`**

Cover: the agent file path and that all tools are `false`; `OPENCODE_CONFIG_CONTENT` disabling `instabox` and `open-computer-use`; env scrubbing of `DISCORD_*`/`POKOWI_*`; `--agent pokowi`; the fallback behaviour (only on 429); and the manual check:

```bash
opencode debug agents | grep -A3 '"id": "pokowi"'
```

- [ ] **Step 3: Verify**

Run: `npm test && npm run build`
Expected: pass (docs-only change must not break build).

- [ ] **Step 4: Commit**

```bash
git add .env.example DEPLOY.md
git commit -m "docs: pokowi chatbot mode and fallback"
```

---

### Task 6: Deploy to the VPS and verify

**Files:** none in the repo; VPS `/data/home/bertaut-bot`.

**Interfaces:**
- Consumes: all previous tasks.
- Produces: running service with the agent installed.

- [ ] **Step 1: Pull and run setup**

```bash
cd /data/home/bertaut-bot
git pull --ff-only
bash setup.sh --no-start
```

Expected: `npm test` and `npm run build` pass; service enabled, not started.

- [ ] **Step 2: Install the agent and check**

```bash
bash setup.sh --no-start --with-opencode
bash setup.sh --check
```

Expected: `OpenCode agent pokowi terpasang`; check reports `service: enabled` and no agent warning.

- [ ] **Step 3: Confirm the agent is registered**

```bash
opencode debug agents | grep -c '"id": "pokowi"'
```

Expected: `1`.

- [ ] **Step 4: Restart and inspect logs**

```bash
systemctl --user restart bertaut-bot.service
sleep 5
systemctl --user --no-pager status bertaut-bot.service | head -20
journalctl --user -u bertaut-bot.service -n 20 --no-pager
```

Expected: `Logged in as Pokowi#0756`, chat ready, panels ready.

- [ ] **Step 5: Report and hand over the live test**

Ask the owner to send `Pokowi tes chatbot` in `#💬｜general`. Expected: exactly one reply, no tool activity, and `journalctl` shows no provider error. If OpenCode is still rate-limited, the reply comes from Pollinations and the log shows no `RateLimitError` surfacing to the staff channel.

---

## Self-review notes

- Spec coverage: agent file (Task 4), MCP disable + env scrub + `--agent` (Task 2), fallback (Tasks 1 and 3), proxy semantics (Task 3), docs (Task 5), deployment (Task 6).
- Review Focus items map to: Task 2 tests (env scrub, MCP config), Task 1 tests (single reply path), Task 3 (proxy), Task 4 + Task 6 step 3 (agent present).
- No test asserts "no tool event in JSONL" because the CLI decides that; it is covered by the manual live test in Task 6 step 5 plus the earlier empirical finding that `tools: false` removes the tool.
