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

test('panel verifikasi minimalis dengan dua baris teks, separator, dan tombol di dalam', () => {
  const views = new VerificationViews();
  const json = views.panel().toJSON() as unknown as ContainerJson;

  assert.equal(json.type, 17);
  assert.equal(json.accent_color, 0x57f287);
  assert.deepEqual(
    json.components.map((component) => component.type),
    [10, 14, 1],
  );

  const text = json.components[0];
  assert.equal(
    text.content,
    "**Verify to unlock BERTAUT.**\nClick the button below to confirm you're human and get the Member role.",
  );
  assert.equal(text.content?.split('\n').length, 2);

  const separator = json.components[1];
  assert.equal(separator.divider, true);
  assert.equal(separator.spacing, 2);

  const button = json.components[2]?.components?.[0];
  assert.equal(button?.custom_id, 'verify_start');
  assert.equal(button?.label, 'Verify');
  assert.equal(button?.style, 3);
  assert.equal(button?.emoji, undefined);
});
