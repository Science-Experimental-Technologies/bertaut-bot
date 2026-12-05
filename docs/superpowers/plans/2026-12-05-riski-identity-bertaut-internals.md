# Riski Identity + BERTAUT Internals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename every internal Pokowi identifier to BERTAUT/bertaut, keep the visible persona as Riski, set the Discord identity to "Riski BOT" with the meme avatar, and deploy to the VPS.

**Architecture:** One mechanical token rename across source, config, deploy scripts, and docs, followed by a coordinated VPS `.env` key migration and a deploy. Persona strings are a separate targeted pass so internal names become BERTAUT while user-facing copy becomes Riski. Discord identity is set through the REST API after the deploy.

**Tech Stack:** TypeScript, discord.js, zod, node:test, systemd user units, Discord REST API.

**Spec:** `docs/superpowers/specs/2026-12-05-riski-identity-bertaut-internals-design.md`

## Global Constraints

- Env keys: `POKOWI_*` -> `BERTAUT_*`; `BERTAUT_PREFIX=Riski`; `BERTAUT_OPENCODE_AGENT=bertaut`.
- Visible persona name is **Riski** everywhere; internal names are **BERTAUT/bertaut**.
- Avatar source: `assets/riski.jpg`, copied from `C:\Users\bayus\OneDrive\Pictures\riskijpg.jpg`.
- Discord username and guild nickname: `Riski BOT`.
- Never print or commit `.env`, Discord tokens, or API keys.
- Historical `docs/superpowers/plans/` and `docs/superpowers/specs/` dated before 2026-12-05 stay untouched.
- All checks must pass before deploy: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.

## Review Focus

- A missed `POKOWI_` key in the VPS `.env` leaves a config default or empty API key: schema test pins `BERTAUT_COOLDOWN_MS`, deploy checks the journal for config errors.
- Old trigger still firing: service test must use prefix `Riski` and the prompt test must use `Riski halo`.
- Persona/agent drift: persona test reads `deploy/opencode/agent/bertaut.md` and asserts `Kamu Riski`.
- Discord rejecting the username change must not block the nickname fallback, and verification must report the real outcome.
- `BERTAUT_API_KEY` must not leak into the OpenCode child process: `opencode-env` test keeps covering the allowlist, and `opencode-cli.client.ts` filters `BERTAUT_`.

---

### Task 1: Rename internals and switch persona/display to Riski

**Files:**
- Create: `assets/riski.jpg`
- Rename: `src/features/chat/pokowi.service.ts` -> `bertaut.service.ts`, `pokowi.logic.ts` -> `bertaut.logic.ts`, `pokowi.prompt.ts` -> `bertaut.prompt.ts`, and their `.test.ts` siblings
- Rename: `deploy/opencode/agent/pokowi.md` -> `bertaut.md`
- Modify: `src/config/schema.ts`, `src/config/BotConfig.ts`, `src/core/services.ts`, `src/listeners/message-create.ts`, `src/commands/chatbot-status.ts`, `src/commands/info.ts`, `src/features/system/info.embed.ts`, `src/features/chat/status.embed.ts`, `src/features/chat/clients/*`, `src/features/chat/clients/test-fixtures/fake-opencode.cjs`
- Modify: `setup.sh`, `.env.example`, `package.json`, `AGENTS.md`, `DEPLOY.md`

**Interfaces:**
- Produces: `BERTAUT_SYSTEM_PROMPT`, `buildBertautMessages`, `BertautService`, `BertautChatStatus`, `Services.bertaut`, config fields `bertaut*`, env keys `BERTAUT_*`.
- Produces: `assets/riski.jpg` (JPEG, ~34 KB, square 496x496).

- [ ] **Step 1: Copy the avatar into the repo**

```powershell
New-Item -ItemType Directory -Force assets | Out-Null
Copy-Item "C:\Users\bayus\OneDrive\Pictures\riskijpg.jpg" "assets\riski.jpg"
Get-Item assets\riski.jpg | Select-Object FullName, Length
```

Expected: `assets\riski.jpg` exists, 34011 bytes.

- [ ] **Step 2: Update the tests to the final names, then watch them fail**

Rename the three test files with `git mv` to `bertaut.logic.test.ts`, `bertaut.prompt.test.ts`, `bertaut.service.test.ts`. In those files replace `pokowi` -> `bertaut`, `POKOWI_` -> `BERTAUT_`, `Pokowi` -> `Bertaut`.

Then apply these test assertions:

`src/features/chat/bertaut.persona.test.ts`:

```ts
import { BERTAUT_SYSTEM_PROMPT } from './bertaut.prompt';

const agentPath = path.resolve(process.cwd(), 'deploy/opencode/agent/bertaut.md');
```

Add to the system-prompt persona test:

```ts
assert.match(prompt, /kamu riski/);
assert.doesNotMatch(prompt, /pokowi/);
```

Add to the agent persona test:

```ts
assert.match(agent, /kamu riski/);
assert.doesNotMatch(agent, /pokowi/);
```

`src/config/schema.test.ts`: use `BERTAUT_COOLDOWN_MS` in inputs, assert `config.bertautCooldownMs`, and assert the invalid-number issue matches `/BERTAUT_COOLDOWN_MS/`.

`src/config/BotConfig.test.ts`: replace `POKOWI_` -> `BERTAUT_` and `pokowi` -> `bertaut`; change the agent-default test to assert `bertaut` and override with `BERTAUT_OPENCODE_AGENT: 'lain'`.

`src/features/chat/status.embed.test.ts`: use `BERTAUT_*` keys, and add:

```ts
assert.match(embed.toJSON().title ?? '', /Status Chatbot Riski/);
```

`src/features/chat/bertaut.prompt.test.ts`: set `prefix: 'Riski'` and trigger content `'Riski halo'`; add a test asserting the empty-trigger fallback is `Halo Riski` when the message only contains the prefix.

`src/features/chat/clients/opencode-cli.client.itest.ts` and `fake-opencode.cjs`: rename the fixture output key `pokowi` -> `bertaut`, use `BERTAUT_API_KEY`, and assert the probe key `bertaut`.

Run:

```powershell
npm test
```

Expected: FAIL — `bertaut.prompt` and friends do not exist yet.

- [ ] **Step 3: Rename files and apply the internal token rename**

```powershell
git mv src/features/chat/pokowi.service.ts src/features/chat/bertaut.service.ts
git mv src/features/chat/pokowi.logic.ts src/features/chat/bertaut.logic.ts
git mv src/features/chat/pokowi.prompt.ts src/features/chat/bertaut.prompt.ts
git mv deploy/opencode/agent/pokowi.md deploy/opencode/agent/bertaut.md
```

In `src/`, `setup.sh`, `.env.example`, `package.json`, and `deploy/opencode/agent/bertaut.md`, apply in this order (case-sensitive):

1. `POKOWI_` -> `BERTAUT_`
2. `pokowi` -> `bertaut`
3. `Pokowi` -> `Bertaut`

Do **not** apply these replacements to `docs/superpowers/plans/`, `docs/superpowers/specs/`, `node_modules/`, or `dist/`.

- [ ] **Step 4: Apply the Riski persona and display strings**

After the token rename, make these targeted replacements:

- `src/features/chat/bertaut.prompt.ts`:
  - `'Kamu Bertaut,` -> `'Kamu Riski,`
  - `'bertaut: ` (example labels) -> `'riski: `
  - `'Halo Bertaut'` -> `'Halo Riski'`
- `src/features/chat/status.embed.ts`: `🤖 Status Chatbot Bertaut` -> `🤖 Status Chatbot Riski`
- `src/commands/chatbot-status.ts`: `Status chatbot Bertaut` -> `Status chatbot Riski`
- `src/features/chat/clients/opencode-cli.client.ts`: `Balas sebagai Bertaut.` -> `Balas sebagai Riski.`
- `src/config/schema.ts`: default prefix `text('Bertaut')` -> `text('Riski')`
- `deploy/opencode/agent/bertaut.md`:
  - `description: Bertaut Discord chat` -> `description: Riski Discord chat`
  - `Kamu Bertaut,` -> `Kamu Riski,`
  - `bertaut: ` example labels -> `riski: `
  - keep the frontmatter agent name produced by the token rename (agent name is internal)
- `package.json`: description becomes `"BERTAUT Discord bot"`.

Update current docs only:

- `AGENTS.md`: env keys `BERTAUT_*`, files `bertaut.*`, agent `bertaut.md`; prose about the chat persona, trigger, and provider chain uses **Riski**; add `assets/riski.jpg` to the code map.
- `DEPLOY.md`: env keys `BERTAUT_*`, agent filename `bertaut.md`; persona references use Riski.
- `.env.example`: keys already renamed; set `BERTAUT_PREFIX=Riski` and `BERTAUT_OPENCODE_AGENT=bertaut`.

- [ ] **Step 5: Run focused tests**

```powershell
npx tsx --test src/features/chat/bertaut.persona.test.ts src/features/chat/bertaut.prompt.test.ts src/config/schema.test.ts src/config/BotConfig.test.ts src/features/chat/status.embed.test.ts src/features/chat/clients/opencode-env.test.ts
```

Expected: PASS.

- [ ] **Step 6: Run the full checks**

```powershell
npm test
npm run typecheck
npm run lint
npm run format:check
npm run build
```

Expected: all pass; test count 154 or more. Update the test count in `AGENTS.md` if it changes.

- [ ] **Step 7: Verify no old identifiers remain outside the archive**

```powershell
rg -i "pokowi" src setup.sh .env.example AGENTS.md DEPLOY.md package.json deploy assets
```

Expected: no matches. Matches under `docs/superpowers/` are allowed.

- [ ] **Step 8: Commit**

```powershell
git add -A
git commit -m "refactor: rename internals to BERTAUT and persona to Riski"
```

---

### Task 2: Migrate the VPS env, deploy, and verify

**Files:**
- Modify on VPS: `/data/home/bertaut-bot/.env` (never committed, never printed)
- Remote service: `bertaut-bot.service`, `bertaut-update.service`

**Interfaces:**
- Consumes: the commit from Task 1.
- Produces: VPS `.env` with only `BERTAUT_*` keys; running bot at the new commit.

- [ ] **Step 1: Pause auto-update before changing anything**

```powershell
ssh -o ConnectTimeout=20 -p 2222 ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh "mkdir -p ~/.config/bertaut-bot && printf 'paused for env rename\n' > ~/.config/bertaut-bot/autoupdate.disabled"
```

Expected: pause file exists; the running bot is still active.

- [ ] **Step 2: Back up and migrate `.env` keys on the VPS**

```powershell
ssh -o ConnectTimeout=20 -p 2222 ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh "cd /data/home/bertaut-bot && mkdir -p ~/bertaut-backups && cp .env ~/bertaut-backups/env-$(date +%Y%m%d-%H%M%S).bak && chmod 600 ~/bertaut-backups/env-*.bak && sed -i 's/^POKOWI_/BERTAUT_/' .env && sed -i 's/^BERTAUT_PREFIX=.*/BERTAUT_PREFIX=Riski/' .env && sed -i 's/^BERTAUT_OPENCODE_AGENT=.*/BERTAUT_OPENCODE_AGENT=bertaut/' .env && (grep -q '^BERTAUT_PREFIX=' .env || echo 'BERTAUT_PREFIX=Riski' >> .env) && (grep -q '^BERTAUT_OPENCODE_AGENT=' .env || echo 'BERTAUT_OPENCODE_AGENT=bertaut' >> .env) && printf 'leftover_pokowi_keys=' && grep -c '^POKOWI_' .env || true; printf 'bertaut_keys=' && grep -c '^BERTAUT_' .env; printf 'prefix=' && grep '^BERTAUT_PREFIX=' .env; printf 'agent=' && grep '^BERTAUT_OPENCODE_AGENT=' .env"
```

Expected: `leftover_pokowi_keys=0`, `bertaut_keys` >= 19, prefix `Riski`, agent `bertaut`. Never print the whole file.

- [ ] **Step 3: Push the commit**

```powershell
git push origin master
```

Expected: `master -> master`.

- [ ] **Step 4: Run the deploy manually**

```powershell
ssh -o ConnectTimeout=20 -p 2222 ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh "cd /data/home/bertaut-bot && bash deploy/instabox/fetchs.sh"
```

Expected: `[autoupdate] success: <new sha>`; exit 0.

- [ ] **Step 5: Verify the VPS state**

```powershell
ssh -o ConnectTimeout=20 -p 2222 ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh "cat ~/.config/bertaut-bot/last-success; cd /data/home/bertaut-bot && git log -1 --oneline; systemctl --user is-active bertaut-bot.service; journalctl --user -u bertaut-bot.service -n 30 --no-pager | grep -Ei 'error|config|BotConfig' || true"
```

Expected: `last-success` equals the pushed sha, HEAD matches, service `active`, and no config errors.

- [ ] **Step 6: Remove the stale generated OpenCode agent and resume auto-update**

```powershell
ssh -o ConnectTimeout=20 -p 2222 ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh "rm -f ~/.config/opencode/agent/pokowi.md; test -f ~/.config/opencode/agent/bertaut.md && echo agent_ok; rm -f ~/.config/bertaut-bot/autoupdate.disabled; test ! -e ~/.config/bertaut-bot/autoupdate.disabled && echo autoupdate_resumed"
```

Expected: `agent_ok` and `autoupdate_resumed`.

- [ ] **Step 7: Verify the persona trigger live**

Use the bot token only inside a VPS-side script; never print it. Fetch the channel list, then post nothing. Confirm the bot is up and that a message starting with `Riski` would match by running the unit tests already added. Do not send test messages into public channels.

---

### Task 3: Set the Discord avatar and display name

**Files:**
- Read: `assets/riski.jpg`
- Temp script on VPS only; not committed

**Interfaces:**
- Consumes: `DISCORD_TOKEN` from the VPS `.env`.
- Produces: bot user with username `Riski BOT`, avatar hash, guild nickname `Riski BOT`.

- [ ] **Step 1: Upload the avatar to the VPS temp directory**

```powershell
scp -P 2222 "assets\riski.jpg" ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh:/tmp/riski-avatar.jpg
```

- [ ] **Step 2: Run the identity script on the VPS**

Script behavior (only statuses and resulting names are printed):

```js
const fs = require('fs');
require('/data/home/bertaut-bot/node_modules/dotenv').config({ path: '/data/home/bertaut-bot/.env' });
const token = process.env.DISCORD_TOKEN;
const image = fs.readFileSync('/tmp/riski-avatar.jpg').toString('base64');
const headers = { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' };
const api = 'https://discord.com/api/v10';

(async () => {
  const avatarRes = await fetch(`${api}/users/@me`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ avatar: `data:image/jpeg;base64,${image}` }),
  });
  console.log('avatar', avatarRes.status);

  const nameRes = await fetch(`${api}/users/@me`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ username: 'Riski BOT' }),
  });
  console.log('username', nameRes.status);

  const nickRes = await fetch(`${api}/guilds/1400099555391045715/members/@me`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ nick: 'Riski BOT' }),
  });
  console.log('nickname', nickRes.status);

  const me = await (await fetch(`${api}/users/@me`, { headers })).json();
  console.log('result', me.username, Boolean(me.avatar));
  const member = await (await fetch(`${api}/guilds/1400099555391045715/members/${me.id}`, { headers })).json();
  console.log('nick', member.nick);
  fs.rmSync('/tmp/riski-avatar.jpg', { force: true });
})();
```

Expected: avatar `200`; username `200` or a 4xx (Discord may restrict bot username changes); nickname `200`; result shows the new avatar and either `Riski BOT` or the old username with nick `Riski BOT`.

- [ ] **Step 3: Verify from Discord**

```powershell
ssh -o ConnectTimeout=20 -p 2222 ibssh_dvzplkaepzaopjccicqhcf7hqy@ssh.instabox.sh "cd /data/home/bertaut-bot && node -e \"require('dotenv').config(); fetch('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bot '+process.env.DISCORD_TOKEN}}).then(r=>r.json()).then(u=>console.log(u.username, u.global_name, u.avatar))\""
```

Expected: username/display name `Riski BOT` (or nickname fallback) and a non-null avatar hash.

- [ ] **Step 4: Verify the panel and command still render**

The verification panel and ticket panel were not changed; after the restart, confirm `bertaut-bot.service` is active and the journal has no panel errors. `/chatbot-status` is checked by eye in Discord if the user wants; the embed test already pins the title `Status Chatbot Riski`.

- [ ] **Step 5: Commit the design/plan docs**

```powershell
git add docs/superpowers/specs/2026-12-05-riski-identity-bertaut-internals-design.md docs/superpowers/plans/2026-12-05-riski-identity-bertaut-internals.md
git commit -m "docs: plan Riski identity and BERTAUT internal rename"
git push origin master
```

---

## Rollback

- Code: `git revert <commit>` and push.
- VPS env: restore the timestamped backup `~/bertaut-backups/env-*.bak` to `.env` (do not print it), then run `bash deploy/instabox/fetchs.sh`.
- Identity: re-run the Task 3 script with the old avatar/username if the user asks.
