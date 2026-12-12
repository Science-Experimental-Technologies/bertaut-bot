import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderKey } from './spotify.panel';
import type { PlaybackView } from './spotify.service';

function view(overrides: Partial<PlaybackView> = {}): PlaybackView {
  return {
    mode: 'ytdlp',
    playing: true,
    paused: false,
    label: 'Selamat Jalan - tipe-X',
    artist: null,
    requester: '412345678901234567',
    url: 'https://youtu.be/x',
    cover: null,
    positionMs: 61_000,
    durationMs: 267_000,
    repeat: false,
    shuffle: false,
    liked: false,
    canNext: true,
    canPrevious: true,
    ...overrides,
  };
}

describe('renderKey panel player', () => {
  it('berubah tiap detik selama lagu jalan', () => {
    assert.notEqual(
      renderKey(view({ positionMs: 61_000 })),
      renderKey(view({ positionMs: 62_000 })),
    );
  });

  it('diam saat pause supaya tidak spam edit', () => {
    const paused = view({ paused: true, positionMs: 61_000 });
    const later = view({ paused: true, positionMs: 65_000 });

    assert.equal(renderKey(paused), renderKey(later));
  });

  it('ikut berubah saat state tombol berubah', () => {
    assert.notEqual(renderKey(view()), renderKey(view({ repeat: true })));
    assert.notEqual(renderKey(view()), renderKey(view({ liked: true })));
  });
});
