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
