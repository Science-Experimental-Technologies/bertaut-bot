import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDaemonConfig } from './spotify.daemon';
import { buildFfmpegArgs } from './spotify.audio';
import { isSpotifyInput, toSpotifyUri } from './spotify.uri';
import { selfVoiceFlags } from '../voice/voice-state';
import { youtubeId, youtubeThumbnail } from './spotify.art';
import {
  buildOembedUrl,
  buildSearchArgs,
  buildStreamArgs,
  buildTranscodeArgs,
  parseSearchOutput,
  pickBest,
  scoreMatch,
  toOembedTarget,
} from './spotify.ytdlp';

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

describe('yt-dlp fallback', () => {
  it('cari hasil dengan filter kategori musik', () => {
    const args = buildSearchArgs('sheila on 7 dan');

    assert.ok(args[args.length - 1].startsWith('https://www.youtube.com/results?search_query='));
    assert.ok(args[args.length - 1].includes('sp=EgIQAQ'));
    assert.ok(args.includes('--skip-download'));
    assert.ok(args.includes('--playlist-end'));
  });

  it('stream audio mentah ke stdout', () => {
    const args = buildStreamArgs('https://www.youtube.com/watch?v=abc');

    assert.deepEqual(args.slice(-3), ['-o', '-', 'https://www.youtube.com/watch?v=abc']);
    assert.ok(args.includes('bestaudio/best'));
  });

  it('transcode stdin ke Ogg/Opus', () => {
    const args = buildTranscodeArgs(128);

    assert.deepEqual(args.slice(-3), ['-f', 'ogg', 'pipe:1']);
    assert.ok(args.includes('pipe:0'));
    assert.ok(args.includes('libopus'));
    assert.ok(args.includes('128k'));
  });

  it('parse output print url, judul, durasi, channel', () => {
    const raw =
      'https://www.youtube.com/watch?v=dGcGbF4ex5o\tSheila on 7 - Dan\t267.4\tSheila on 7 - Topic\n';
    assert.deepEqual(parseSearchOutput(raw), {
      url: 'https://www.youtube.com/watch?v=dGcGbF4ex5o',
      title: 'Sheila on 7 - Dan',
      durationMs: 267400,
      channel: 'Sheila on 7 - Topic',
    });
  });

  it('tolak output yang bukan hasil', () => {
    assert.equal(parseSearchOutput('ERROR: nope\n'), null);
    assert.equal(parseSearchOutput(''), null);
  });

  it('pilih audio dari channel Topic dan buang cover', () => {
    const target = { title: 'Dan', artists: 'Sheila on 7', durationMs: 267400 };
    const topic = {
      url: 'https://www.youtube.com/watch?v=abc',
      title: 'Sheila on 7 - Dan',
      durationMs: 267400,
      channel: 'Sheila on 7 - Topic',
    };
    const cover = {
      url: 'https://www.youtube.com/watch?v=xyz',
      title: 'Sheila on 7 - Dan (cover akustik)',
      durationMs: 300000,
      channel: 'Random Guitar',
    };

    assert.ok(scoreMatch(topic, target) > scoreMatch(cover, target));
    assert.equal(pickBest([cover, topic], target)?.url, 'https://www.youtube.com/watch?v=abc');
  });

  it('buang semua hasil kalau skornya di bawah ambang', () => {
    const target = { title: 'Dan', artists: 'Sheila on 7', durationMs: 267400 };
    const noise = {
      url: 'https://www.youtube.com/watch?v=xyz',
      title: 'Sheila on 7 - Dan (cover akustik)',
      durationMs: 300000,
      channel: 'Random Guitar',
    };

    assert.equal(pickBest([noise], target), null);
  });

  it('naikkan skor audio auto-generated YouTube', () => {
    const target = { title: 'Dan', artists: 'Sheila on 7', durationMs: 267400 };
    const auto = {
      url: 'https://www.youtube.com/watch?v=auto',
      title: 'Sheila on 7 - Dan',
      durationMs: 267400,
      channel: 'Sheila on 7 - Auto-generated by YouTube',
    };
    const plain = { ...auto, url: 'https://www.youtube.com/watch?v=plain', channel: 'Sheila on 7' };

    assert.ok(scoreMatch(auto, target) > scoreMatch(plain, target));
  });

  it('cetak empat field dengan pemisah tab', () => {
    const args = buildSearchArgs('dan', 2);

    assert.equal(
      args[args.indexOf('--print') + 1],
      '%(webpage_url)s\t%(title)s\t%(duration)s\t%(uploader)s',
    );
  });

  it('ubah link Spotify jadi target oEmbed', () => {
    assert.equal(
      toOembedTarget(`https://open.spotify.com/track/${ID}?si=x`),
      `https://open.spotify.com/track/${ID}`,
    );
    assert.equal(
      buildOembedUrl(`https://open.spotify.com/track/${ID}`),
      `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${ID}`)}`,
    );
    assert.equal(toOembedTarget('lagu random'), null);
  });
});

describe('voice state natural', () => {
  it('mic nyala saat lagu jalan, mute saat idle', () => {
    assert.deepEqual(selfVoiceFlags(true), { selfMute: false, selfDeaf: false });
    assert.deepEqual(selfVoiceFlags(false), { selfMute: true, selfDeaf: true });
  });
});

describe('cover YouTube', () => {
  it('ambil id dari semua bentuk url', () => {
    assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(youtubeId('https://youtu.be/dQw4w9WgXcQ?t=10'), 'dQw4w9WgXcQ');
    assert.equal(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(youtubeId('https://example.com/nope'), null);
  });

  it('bikin thumbnail dari id', () => {
    assert.equal(
      youtubeThumbnail('https://youtu.be/dQw4w9WgXcQ'),
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    );
    assert.equal(youtubeThumbnail('bukan url'), null);
  });
});
