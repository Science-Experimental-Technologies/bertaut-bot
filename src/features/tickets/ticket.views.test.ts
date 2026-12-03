import assert from 'node:assert/strict';
import test from 'node:test';
import type { Guild } from 'discord.js';
import { TicketViews } from './ticket.views';

interface ContainerJson {
  type: number;
  accent_color: number;
  components: Array<{
    type: number;
    content?: string;
    divider?: boolean;
    components?: Array<{ content?: string; custom_id?: string; label?: string; emoji?: unknown }>;
    accessory?: { media?: { url?: string } };
  }>;
}

function guild(icon: string | null = 'https://cdn.example/icon.png'): Guild {
  return { iconURL: () => icon } as unknown as Guild;
}

test('panel ticket memakai satu container dengan teks, divider, dan tombol', () => {
  const views = new TicketViews();
  const json = views.panel(guild()).toJSON() as unknown as ContainerJson;

  assert.equal(json.type, 17);
  assert.equal(json.accent_color, 0x0a84ff);

  const section = json.components[0];
  assert.equal(section.type, 9);
  assert.match(section.components?.[0]?.content ?? '', /## 🎫 BERTAUT Support/);
  assert.match(
    section.components?.[0]?.content ?? '',
    /\*\*Butuh bantuan\?\*\*\n\nBuka ticket kalau ada pertanyaan/,
  );
  assert.match(section.components?.[0]?.content ?? '', /Jelaskan masalahmu dengan jelas/);
  assert.equal(section.accessory?.media?.url, 'https://cdn.example/icon.png');

  const separator = json.components[1];
  assert.equal(separator.type, 14);
  assert.equal(separator.divider, true);

  const button = json.components[2]?.components?.[0];
  assert.equal(button?.custom_id, 'ticket_open');
  assert.equal(button?.label, 'Buka Ticket');
  assert.equal(button?.emoji?.name, '🎫');
});

test('panel ticket tanpa icon tetap memakai container yang sama', () => {
  const views = new TicketViews();
  const json = views.panel(guild(null)).toJSON() as unknown as ContainerJson;

  assert.equal(json.type, 17);
  assert.equal(json.components[0]?.type, 10);
  assert.match(json.components[0]?.content ?? '', /## 🎫 BERTAUT Support/);
});
