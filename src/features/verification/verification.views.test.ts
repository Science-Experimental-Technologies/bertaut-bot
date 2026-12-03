import assert from 'node:assert/strict';
import test from 'node:test';
import { VerificationViews } from './verification.views';

interface ContainerJson {
  type: number;
  accent_color: number;
  components: Array<{
    type: number;
    content?: string;
    divider?: boolean;
    spacing?: number;
    components?: Array<{ custom_id?: string; label?: string; style?: number; emoji?: unknown }>;
  }>;
}

test('panel verifikasi komunitas dengan teks, separator, dan tombol di dalam', () => {
  const views = new VerificationViews('1565414494627176629');
  const json = views.panel().toJSON() as unknown as ContainerJson;

  assert.equal(json.type, 17);
  assert.equal(json.accent_color, 0x57f287);
  assert.deepEqual(
    json.components.map((component) => component.type),
    [10, 14, 1],
  );

  const text = json.components[0];
  assert.match(text.content ?? '', /\*\*Selamat datang di BERTAUT!\*\*/);
  assert.match(text.content ?? '', /role \*\*Anggota\*\*/);
  assert.match(text.content ?? '', /<#1565414494627176629>/);

  const separator = json.components[1];
  assert.equal(separator.divider, true);
  assert.equal(separator.spacing, 2);

  const button = json.components[2]?.components?.[0];
  assert.equal(button?.custom_id, 'verify_start');
  assert.equal(button?.label, 'Verifikasi');
  assert.equal(button?.style, 3);
  assert.equal(button?.emoji?.name, '✅');
});
