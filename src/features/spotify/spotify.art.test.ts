import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { artworkUrl, metadataMatches, youtubeId, youtubeThumbnail } from './spotify.art';

describe('metadataMatches', () => {
  it('menerima judul yang ada di kueri YouTube', () => {
    assert.equal(
      metadataMatches('Tipe-X - Selamat Jalan (Official Video)', {
        title: 'Selamat Jalan',
        artist: 'Tipe-X',
      }),
      true,
    );
  });

  it('menerima walau judul panjang, asal artisnya cocok', () => {
    assert.equal(
      metadataMatches('Fourtwnty - Zona Nyaman (Official Music Video)', {
        title: 'Zona Nyaman (From "Filosofi Kopi 2: Ben & Jody")',
        artist: 'Fourtwnty',
      }),
      true,
    );
  });

  it('menolak hasil yang nyasar', () => {
    assert.equal(
      metadataMatches('instrumental study beat 10 hours', {
        title: 'Roses (feat. ROZES)',
        artist: 'The Chainsmokers',
      }),
      false,
    );
  });

  it('menolak metadata kosong', () => {
    assert.equal(metadataMatches('apa saja', { title: null, artist: null }), false);
    assert.equal(metadataMatches('', { title: 'Selamat Jalan', artist: 'Tipe-X' }), false);
  });

  it('abaikan beda kapital, tanda baca, dan aksen', () => {
    assert.equal(
      metadataMatches('Déwa 19 - Kangen (Official)', { title: 'Kangen', artist: 'Dewa 19' }),
      true,
    );
  });
});

describe('artworkUrl', () => {
  it('menaikkan resolusi ke 600x600', () => {
    assert.equal(
      artworkUrl('https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg'),
      'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg',
    );
    assert.equal(artworkUrl(undefined), null);
  });
});

describe('youtubeId', () => {
  it('membaca semua bentuk URL', () => {
    assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(youtubeId('https://youtu.be/dQw4w9WgXcQ?t=10'), 'dQw4w9WgXcQ');
    assert.equal(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(youtubeId('https://example.com/video'), null);
  });

  it('bikin thumbnail cadangan', () => {
    assert.equal(
      youtubeThumbnail('https://youtu.be/dQw4w9WgXcQ'),
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    );
    assert.equal(youtubeThumbnail('bukan url'), null);
  });
});
