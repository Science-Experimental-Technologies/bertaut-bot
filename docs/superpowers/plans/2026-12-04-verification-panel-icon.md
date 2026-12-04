# Verification Panel Icon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the verification panel the same server-icon thumbnail treatment as the ticket panel.

**Architecture:** Wrap the verification text in a `SectionBuilder` with a `ThumbnailBuilder` when the guild has an icon, falling back to a plain `TextDisplayBuilder` when it does not. The panel manager passes the fetched guild into the view.

**Tech Stack:** TypeScript, discord.js Components V2, node:test.

**Spec:** `docs/superpowers/specs/2026-12-04-verification-panel-icon-design.md`

## Global Constraints

- Panel remains a single Components V2 container with the existing success accent color `0x57f287`.
- Keep the existing text, separator, and `verify_start` button unchanged.
- Use `guild.iconURL({ size: 256 })`; no new image assets or env vars.
- No icon must not break the panel; render the text display without a section.

## Review Focus

- Guild icon URL missing or null: panel still renders text, separator, and button.
- Existing panel message is edited through `PanelManager.ensure()`; no manual deletion needed.
- Ticket panel behavior must not change.

---

### Task 1: Add guild icon thumbnail to verification panel

**Files:**
- Modify: `src/features/verification/verification.views.ts`
- Modify: `src/features/verification/verification.panel.manager.ts`
- Test: `src/features/verification/verification.views.test.ts`

**Interfaces:**
- Consumes: `Guild` from `discord.js`.
- Produces: `VerificationViews.panel(guild: Guild): ContainerBuilder`.

- [ ] **Step 1: Write the failing tests**

Replace `src/features/verification/verification.views.test.ts` with:

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Guild } from 'discord.js';
import { VerificationViews } from './verification.views';

interface ContainerJson {
  type: number;
  accent_color: number;
  components: Array<{
    type: number;
    content?: string;
    divider?: boolean;
    spacing?: number;
    components?: Array<{
      content?: string;
      custom_id?: string;
      label?: string;
      style?: number;
      emoji?: unknown;
    }>;
    accessory?: { media?: { url?: string } };
  }>;
}

function guild(icon: string | null = 'https://cdn.example/icon.png'): Guild {
  return { iconURL: () => icon } as unknown as Guild;
}

test('panel verifikasi memakai icon server sebagai thumbnail', () => {
  const views = new VerificationViews('1565414494627176629');
  const json = views.panel(guild()).toJSON() as unknown as ContainerJson;

  assert.equal(json.type, 17);
  assert.equal(json.accent_color, 0x57f287);
  assert.deepEqual(
    json.components.map((component) => component.type),
    [9, 14, 1],
  );

  const section = json.components[0];
  assert.equal(section.type, 9);
  assert.match(section.components?.[0]?.content ?? '', /\*\*Selamat datang di BERTAUT!\*\*/);
  assert.match(section.components?.[0]?.content ?? '', /role \*\*Anggota\*\*/);
  assert.match(section.components?.[0]?.content ?? '', /<#1565414494627176629>/);
  assert.equal(section.accessory?.media?.url, 'https://cdn.example/icon.png');

  const separator = json.components[1];
  assert.equal(separator.divider, true);
  assert.equal(separator.spacing, 2);

  const button = json.components[2]?.components?.[0];
  assert.equal(button?.custom_id, 'verify_start');
  assert.equal(button?.label, 'Verifikasi');
  assert.equal(button?.style, 3);
  assert.equal(button?.emoji?.name, '✅');
});

test('panel verifikasi tanpa icon tetap memakai text display', () => {
  const views = new VerificationViews('1565414494627176629');
  const json = views.panel(guild(null)).toJSON() as unknown as ContainerJson;

  assert.equal(json.type, 17);
  assert.deepEqual(
    json.components.map((component) => component.type),
    [10, 14, 1],
  );
  assert.match(json.components[0]?.content ?? '', /\*\*Selamat datang di BERTAUT!\*\*/);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx tsx --test src/features/verification/verification.views.test.ts`

Expected: FAIL because `panel()` does not accept a guild and returns a text display first.

- [ ] **Step 3: Implement the section and fallback**

In `src/features/verification/verification.views.ts`, import `SectionBuilder`, `ThumbnailBuilder`, and `type Guild`; build the text display once, then:

```ts
panel(guild: Guild): ContainerBuilder {
  const text = new TextDisplayBuilder().setContent(
    [
      '**Selamat datang di BERTAUT!**',
      '',
      'Klik tombol di bawah untuk mendapatkan role **Anggota** dan membuka akses ke channel komunitas.',
      '',
      '• Satu klik, langsung terverifikasi.',
      '• Role Anggota membuka akses channel publik.',
      `• Kalau ada kendala, buka ticket di <#${this.supportChannelId}>.`,
    ].join('\n'),
  );
  const icon = guild.iconURL({ size: 256 });
  const container = new ContainerBuilder().setAccentColor(colors.success);

  if (icon) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text)
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)),
    );
  } else {
    container.addTextDisplayComponents(text);
  }

  return container
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Large),
    )
    .addActionRowComponents(this.row());
}
```

- [ ] **Step 4: Pass the guild from the manager**

In `src/features/verification/verification.panel.manager.ts`, rename `_guild` to `guild` and call `this.views.panel(guild)`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx tsx --test src/features/verification/verification.views.test.ts`

Expected: PASS, 2 tests.

- [ ] **Step 6: Run the full checks**

Run: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.

Expected: all pass. Update the test count in `AGENTS.md` if the total changes.

- [ ] **Step 7: Commit**

```bash
git add src/features/verification/verification.views.ts src/features/verification/verification.panel.manager.ts src/features/verification/verification.views.test.ts AGENTS.md docs/superpowers/specs/2026-12-04-verification-panel-icon-design.md docs/superpowers/plans/2026-12-04-verification-panel-icon.md
git commit -m "feat: add guild icon to verification panel"
```
