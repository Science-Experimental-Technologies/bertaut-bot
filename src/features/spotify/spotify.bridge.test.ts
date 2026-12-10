import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDaemonConfig } from './spotify.daemon';
import { buildFfmpegArgs } from './spotify.audio';
import { isSpotifyInput, toSpotifyUri } from './spotify.uri';

const ID = '4uLU6hMCjMI75M1A2tKUQC';

describe('toSpotifyUri', () => {
  it('menerima URI spotify', () => {
    assert.equal(toSpotifyUri(`spotify:track:${ID}`), `spotify:track:${ID}`);
    assert.equal(toSpotifyUri(`  spotify:album:${ID}  `), `spotify:album:${ID}`);
  });

  it('menerima link open.spotify.com termasuk query dan intl', () => {
    assert.equal(
      toSpotifyUri(`https://open.spotify.com/track/${ID}?si=abc123`),
      `spotify:track:${ID}`,
    );
    assert.equal(
      toSpotifyUri(`https://open.spotify.com/intl-id/playlist/${ID}`),
      `spotify:playlist:${ID}`,
    );
  });

  it('menolak input yang bukan objek Spotify', () => {
    assert.equal(toSpotifyUri('never gonna give you up'), null);
    assert.equal(toSpotifyUri('https://example.com/track/abc'), null);
    assert.equal(toSpotifyUri(`spotify:user:${ID}`), null);
    assert.equal(toSpotifyUri(''), null);
  });

  it('isSpotifyInput konsisten dengan toSpotifyUri', () => {
    assert.equal(isSpotifyInput(`spotify:track:${ID}`), true);
    assert.equal(isSpotifyInput('lagu random'), false);
  });
});

describe('buildDaemonConfig', () => {
  it('menulis pipe backend, device auth, dan port API', () => {
    const config = buildDaemonConfig({
      deviceName: 'Riski VC',
      pipePath: '/data/home/bertaut-bot/data/spotify.pcm',
      bitrate: 320,
      apiHost: '127.0.0.1',
      apiPort: 3678,
    });

    assert.match(config, /^audio_backend: pipe$/m);
    assert.match(config, /^audio_output_pipe_format: s16le$/m);
    assert.match(config, /^audio_output_pipe_wait_for_reader: true$/m);
    assert.match(config, /^bitrate: 320$/m);
    assert.match(config, /^ {2}type: device_auth$/m);
    assert.match(config, /^ {2}port: 3678$/m);
    assert.match(config, /^search:$/m);
  });

  it('meng-escape quote di nama device', () => {
    const config = buildDaemonConfig({
      deviceName: 'Riski "VC"',
      pipePath: '/tmp/a.pcm',
      bitrate: 160,
      apiHost: '127.0.0.1',
      apiPort: 3678,
    });

    assert.match(config, /device_name: "Riski \\"VC\\""/);
  });
});

describe('buildFfmpegArgs', () => {
  it('baca PCM dari FIFO dan output Ogg/Opus ke stdout', () => {
    const args = buildFfmpegArgs({ pipePath: '/tmp/spotify.pcm', bitrate: 96 });

    assert.deepEqual(args.slice(-3), ['-f', 'ogg', 'pipe:1']);
    assert.equal(args[args.length - 1], 'pipe:1');
    assert.ok(args.includes('libopus'));
    assert.ok(args.includes('/tmp/spotify.pcm'));
    assert.ok(args.includes('96k'));
  });
});
