// Pruebas de la lógica, sin red. Abre http://localhost:4173/tests/index.html
import { Queue } from '../js/core/queue.js';
import { readTags, fromFileName } from '../js/core/id3.js';
import { cleanTrack, cleanPlace, cleanProfile } from '../js/core/store.js';
import { fromSpotifyJson, fromCsv, fromText, readLists, sameSong } from '../js/core/lists.js';
import { toFind, wantOf } from '../js/sources/finder.js';
import { httpsOnly } from '../js/core/net.js';
import { readLink, isArtist, idOf, PROFILE, SONGS, isSongs, partOf, cleanLink, FINDERS } from '../js/core/links.js';
import { profileTracks } from '../js/sources/profiles.js';
import { linksOf, linksOfClaims, cleanCatalog, songKey, videoKeys } from '../js/sources/artists.js';
import { toTrack as fromAudius } from '../js/sources/audius.js';
import { luceneQuery, seconds, pickFiles, toTracks, canStream, toItem } from '../js/sources/archive.js';
import { toStation } from '../js/sources/radio.js';
import { videoId, playlistId, cannotImport } from '../js/sources/youtube.js';
import { tone } from '../js/ui/color.js';

const results = [];
const same = (a, b, what = '') => { const x = JSON.stringify(a); const y = JSON.stringify(b); if (x !== y) throw new Error(`${what} esperaba ${y}, salió ${x}`); };
async function test(name, fn) {
  let error = null;
  try { await fn(); } catch (e) { error = e.message; }
  results.push({ name, error });
  const li = document.createElement('li');
  li.textContent = error ? `${name}: ${error}` : name;
  if (error) li.className = 'mal';
  document.getElementById('out').append(li);
}
const T = (...names) => names.map((n) => ({ id: n, title: n }));
const order = (q) => q.items.map((e) => e.track.id).join('');

await test('la cola avanza y se acaba', () => {
  const q = new Queue(); q.set(T('a', 'b'), 0);
  same(q.next().track.id, 'b'); same(q.next(), null); same(q.current.track.id, 'b');
});
await test('repetir cola y repetir una', () => {
  const q = new Queue(); q.set(T('a', 'b'), 1); q.repeat = 'all';
  same(q.next().track.id, 'a'); q.repeat = 'one';
  same(q.next({ auto: true }).track.id, 'a', 'auto'); same(q.next().track.id, 'b', 'a mano');
});
await test('aleatorio conserva la actual y vuelve al orden', () => {
  const q = new Queue({}, () => 0); q.set(T('a', 'b', 'c', 'd', 'e'), 2); q.setShuffle(true);
  same(q.current.track.id, 'c'); same(q.items.length, 5); same([...order(q)].sort().join(''), 'abcde');
  q.setShuffle(false); same(order(q), 'abcde'); same(q.current.track.id, 'c');
});
await test('añadir a continuación mantiene el orden, también con aleatorio', () => {
  const q = new Queue(); q.set(T('a', 'b'), 0); q.addNext(...T('x', 'y')); same(order(q), 'axyb');
  const r = new Queue({}, () => 0); r.set(T('a', 'b', 'c'), 0); r.setShuffle(true); r.addNext(...T('x')); r.setShuffle(false); same(order(r), 'axbc');
});
await test('quitar y mover no cambian lo que suena', () => {
  const q = new Queue(); q.set(T('a', 'b', 'c', 'd'), 1);
  same(q.remove(q.items[1].qid), false); q.remove(q.items[0].qid); same(q.current.track.id, 'b');
  q.moveUpcoming(1, 0); same(order(q), 'bdc'); q.clearUpcoming(); same(order(q), 'b');
});
await test('la cola se guarda y se recupera; datos rotos no la rompen', () => {
  const q = new Queue(); q.set(T('a', 'b'), 1);
  same(new Queue(JSON.parse(JSON.stringify(q))).current.track.id, 'b');
  same(new Queue({ items: 'x', index: 9 }).current, null); same(new Queue({ items: [null, { track: { id: 'a' } }], index: 9 }).index, 0);
});

function id3(version, frames, enc = 3) {
  const te = new TextEncoder(); const parts = [];
  for (const [id, text] of frames) {
    const data = enc === 1 ? [1, 0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])] : [3, ...te.encode(text)];
    const n = data.length;
    const len = version === 4 ? [n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127] : [n >> 24 & 255, n >> 16 & 255, n >> 8 & 255, n & 255];
    parts.push(...te.encode(id), ...len, 0, 0, ...data);
  }
  parts.push(...new Array(20).fill(0));
  const n = parts.length;
  return new Blob([new Uint8Array([0x49, 0x44, 0x33, version, 0, 0, n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127, ...parts])]);
}
await test('lee etiquetas ID3 2.3 y 2.4 con acentos', async () => {
  same(await readTags(id3(3, [['TIT2', 'Canción'], ['TPE1', 'Peña']], 1)), { title: 'Canción', artist: 'Peña' });
  const long = 'ñ'.repeat(100);
  same(await readTags(id3(4, [['TIT2', long], ['TALB', 'Álbum']])), { title: long, album: 'Álbum' });
  same(await readTags(new Blob(['no es un mp3'])), {});
});
await test('nombre de archivo → artista y título', () => {
  same(fromFileName('03 - Los Planetas - Un buen día.mp3'), { artist: 'Los Planetas', title: 'Un buen día' });
  same(fromFileName('nota_de_voz.m4a'), { title: 'nota de voz' });
});
await test('solo pasan direcciones https y fuentes conocidas', () => {
  same(httpsOnly('javascript:alert(1)'), null); same(httpsOnly('http://a.com/x'), null);
  same(cleanTrack({ src: 'otra', ref: '1' }), null); same(cleanTrack({ src: 'radio', ref: '1', url: 'http://a.com' }), null);
  const t = cleanTrack({ src: 'audius', ref: '1', title: 'x', link: 'javascript:alert(1)', art: 'https://a.com/i.jpg', id: 'mentira' });
  same([t.id, t.link, t.art], ['audius:1', undefined, 'https://a.com/i.jpg']);
});
await test('Audius: descarta lo que no se puede oír gratis', () => {
  const t = { id: 'A', title: 'x', duration: 5, user: { name: 'n', id: 'u' } };
  same(fromAudius(t).id, 'audius:A'); same(fromAudius({ ...t, is_stream_gated: true }), null); same(fromAudius({ ...t, access: { stream: false } }), null);
});
await test('Internet Archive: consulta, duraciones y un MP3 por canción', () => {
  same(luceneQuery('AC/DC "live" OR'), '(collection:etree OR collection:netlabels) AND format:MP3 AND (title:AC OR creator:AC) AND (title:DC OR creator:DC) AND (title:live OR creator:live)');
  same(luceneQuery('!!'), null); same([seconds('05:23'), seconds('1:00:01'), seconds('256.78'), seconds()], [323, 3601, 257, 0]);
  const files = [{ name: 't10.mp3', format: 'VBR MP3' }, { name: 't2_64kb.mp3', format: '64Kbps MP3' }, { name: 't2.mp3', format: 'VBR MP3', title: 'Dos' }, { name: 't2.flac' }];
  same(pickFiles(files).map((f) => f.name), ['t2.mp3', 't10.mp3']);
  same(toTracks('un disco', { title: 'D' }, [{ name: 'a/b #1.mp3' }])[0].url, 'https://archive.org/download/un%20disco/a/b%20%231.mp3');
});
await test('Internet Archive: respeta los discos restringidos, salvo los de solo escuchar', () => {
  same([canStream({}), canStream({ 'access-restricted-item': 'true' }), canStream({ 'access-restricted-item': 'true', collection: ['etree', 'stream_only'] })], [true, false, true]);
});
await test('Internet Archive: separa sala y fecha en los conciertos', () => {
  const d = toItem({ identifier: 'x', title: 'Grateful Dead Live at Barton Hall on 1977-05-08', creator: 'Grateful Dead', collection: ['etree'] });
  same([d.title, d.artist, d.year], ['Barton Hall', 'Grateful Dead', '8/5/1977']);
  same(toItem({ identifier: 'y', title: ['Disco'], year: 2012 }).year, '2012');
});
await test('radios: ni http ni HLS', () => {
  const s = { stationuuid: '1', name: ' # Uno', url_resolved: 'https://a.com/x' };
  same(toStation(s).title, 'Uno'); same(toStation({ ...s, hls: 1 }), null); same(toStation({ ...s, url_resolved: 'http://a.com/x' }), null);
});
await test('reconoce enlaces de YouTube y rechaza los demás', () => {
  const id = 'M7lc1UVf-VE';
  for (const u of [`https://youtu.be/${id}?si=x`, `https://www.youtube.com/watch?v=${id}&t=3`, `https://music.youtube.com/watch?v=${id}`, `https://m.youtube.com/shorts/${id}`]) same(videoId(u), id, u);
  same(videoId(`https://youtube.com.malo.com/watch?v=${id}`), null); same(videoId('techno'), null);
});
await test('la cola recuerda de qué lista sale', () => {
  const q = new Queue(); q.set(T('a', 'b'), 0, { key: 'lista/1', name: 'Coche' });
  same(new Queue(JSON.parse(JSON.stringify(q))).context, { key: 'lista/1', name: 'Coche' });
  q.set(T('c'), 0); same(q.context, null); same(new Queue({ context: 'x' }).context, null);
});
await test('el texto blanco se lee sobre cualquier color de carátula', () => {
  const probe = document.createElement('i'); document.body.append(probe);
  for (let h = 0; h < 360; h += 10) {
    probe.style.color = tone(h, 0.68);
    const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const contrast = 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
    if (contrast < 4.5) throw new Error(`tono ${h}: ${contrast.toFixed(1)}`);
  }
  probe.remove();
});

await test('Spotify: lee las listas y los me gusta de su descarga de datos', () => {
  const lists = fromSpotifyJson({ playlists: [
    { name: 'Coche', items: [{ track: { trackName: 'Strobe', artistName: 'deadmau5', albumName: 'For Lack' }, episode: null, localTrack: null }, { track: null, episode: { episodeName: 'x' } }, { track: null, localTrack: { trackName: 'Mía' } }] },
    { name: 'Vacía', items: [] }] });
  same(lists, [{ name: 'Coche', songs: [{ title: 'Strobe', artist: 'deadmau5', album: 'For Lack', dur: 0 }, { title: 'Mía', artist: '', album: '', dur: 0 }] }]);
  same(fromSpotifyJson({ tracks: [{ artist: 'A', album: 'B', track: 'C', uri: 'x' }] })[0].songs[0].title, 'C');
  same(fromSpotifyJson({ playlists: 'x' }), []); same(fromSpotifyJson(null), []);
});
await test('CSV: Exportify, TuneMyMusic y Soundiiz', () => {
  const a = fromCsv('\uFEFF"Track URI","Track Name","Album Name","Album Artist Name(s)","Artist Name(s)","Track Duration (ms)"\r\n"spotify:track:1","Hola, ""tú""","Al","Otro","Uno;Dos","215000"\r\n', 'mi lista');
  same(a, [{ name: 'mi lista', songs: [{ title: 'Hola, "tú"', artist: 'Uno, Dos', album: 'Al', dur: 215 }] }]);
  const b = fromCsv('Track name,Artist name,Album,Playlist name,Type,ISRC\nA,X,,Una,Playlist,1\nB,Y,,Dos,Playlist,2\nC,X,,Una,Playlist,3', 'z');
  same(b.map((l) => [l.name, l.songs.length]), [['Una', 2], ['Dos', 1]]);
  same(fromCsv('title;artist;album;isrc\nA;X;;', 'z')[0].songs[0].artist, 'X');
  same(fromCsv('hola\nadiós', 'z'), null);
});
await test('texto: una canción por línea', () => {
  same(fromText('1. Rosalía - Malamente\n\n- Daft Punk – One More Time\nhttps://open.spotify.com/track/1\n99 Problems', 'z')[0].songs.map((s) => [s.artist, s.title]), [['Rosalía', 'Malamente'], ['Daft Punk', 'One More Time'], ['', '99 Problems']]);
});
await test('ZIP de Spotify, comprimido y sin comprimir', async () => {
  const enc = new TextEncoder();
  const u16 = (n) => [n & 255, n >> 8]; const u32 = (n) => [...u16(n & 65535), ...u16(n >>> 16)];
  const zip = async (files) => {
    const parts = []; const dir = []; let at = 0;
    for (const [name, text, pack] of files) {
      const raw = enc.encode(text); const n = enc.encode(name);
      const data = pack ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()) : raw;
      const meta = [...u16(20), ...u16(0), ...u16(pack ? 8 : 0), ...u32(0), ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(n.length), ...u16(0)];
      const head = new Uint8Array([...u32(0x04034b50), ...meta, ...n]);
      dir.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...meta, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at), ...n]));
      parts.push(head, data); at += head.length + data.length;
    }
    const size = dir.reduce((a, d) => a + d.length, 0);
    return new File([...parts, ...dir, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(at), ...u16(0)])], 'my_spotify_data.zip');
  };
  const pl = (name) => JSON.stringify({ playlists: [{ name, items: [{ track: { trackName: 'ñ', artistName: 'a' } }] }] });
  const lists = await readLists(await zip([['Spotify Account Data/Playlist1.json', pl('Uno'), true], ['Spotify Account Data/Userdata.json', '{"email":"x"}', true], ['Spotify Account Data/Playlist2.json', pl('Dos'), false]]));
  same(lists.map((l) => [l.name, l.songs[0].title]), [['Uno', 'ñ'], ['Dos', 'ñ']]);
  let msg = ''; try { await readLists(new File(['{"a":1}'], 'x.json')); } catch (e) { msg = e.message; } same(msg, 'No encuentro listas en ese archivo.');
});
await test('solo da por buena la misma canción del mismo artista', () => {
  const w = { title: 'Tití Me Preguntó (feat. X) - Remastered 2011', artist: 'Bad Bunny, Otro', dur: 200 };
  same(sameSong(w, { title: 'titi me pregunto', artist: 'BAD BUNNY', dur: 205 }), true);
  same(sameSong(w, { title: 'Bad Bunny - Tití Me Preguntó', artist: 'Bad Bunny', dur: 0 }), true);
  same(sameSong(w, { title: 'Tití Me Preguntó (Remix)', artist: 'Bad Bunny', dur: 200 }), false);
  same(sameSong(w, { title: 'Tití Me Preguntó', artist: 'Fan de Bad Bunny', dur: 200 }), false);
  same(sameSong(w, { title: 'Tití Me Preguntó', artist: 'Bad Bunny', dur: 260 }), false);
  same(sameSong({ title: 'X', artist: '' }, { title: 'X', artist: '' }), false);
});
await test('sabe qué canción es un vídeo y la reconoce en tus MP3', () => {
  const video = (title, artist) => wantOf({ src: 'youtube', title, artist });
  same(video('XXXTENTACION - SAD!', 'XXXTENTACION'), { title: 'SAD!', artist: 'XXXTENTACION', dur: 0 });
  same(video('SAD!', 'XXXTENTACION - Topic').artist, 'XXXTENTACION');
  same(video('WALLACE - DIOSA (Prod. Saven)', 'WALLACE').title, 'DIOSA');
  same(sameSong(video('XXXTENTACION - changes (Official Audio)', 'xxxtentacionVEVO'), { title: 'Changes', artist: 'XXXTENTACION', dur: 122 }), true);
  same(sameSong(video('XXXTENTACION - changes', 'Un fan'), { title: 'Changes (Remix)', artist: 'XXXTENTACION' }), false);
  same(wantOf({ src: 'youtube', title: 'v', artist: 'c', want: { title: 'Strobe', artist: 'deadmau5', dur: 600 } }).title, 'Strobe');
});
await test('las importadas se guardan con lo que se pedía', () => {
  const f = toFind({ title: 'Strobe', artist: 'deadmau5', album: 'A', dur: 600 });
  same(cleanTrack(f).id, 'find:deadmau5|strobe');
  same(cleanTrack({ src: 'youtube', ref: 'abc', title: 'v', want: { title: 'Strobe', artist: 'deadmau5', dur: 600.4, malo: 1 } }).want, { title: 'Strobe', artist: 'deadmau5', dur: 600 });
});
await test('reconoce listas de YouTube y avisa de las que no se pueden traer', () => {
  for (const u of ['https://www.youtube.com/playlist?list=PLabc_-1', 'https://youtube.com/watch?v=M7lc1UVf-VE&list=PLabc_-1', 'https://music.youtube.com/playlist?list=PLabc_-1&si=z', 'https://youtu.be/M7lc1UVf-VE?list=PLabc_-1']) same(playlistId(u), 'PLabc_-1', u);
  same([playlistId('https://youtube.com.malo.com/playlist?list=PLabc'), playlistId('hola'), playlistId('https://youtu.be/M7lc1UVf-VE')], [null, null, null]);
  same(['WL', 'LL', 'RDabc', 'PLabc', 'RDCLAK5uy_x', 'OLAK5uy_x'].map((x) => !!cannotImport(x)), [true, true, true, false, false, false]);
});
await test('discos y artistas guardados: solo direcciones conocidas y datos seguros', () => {
  same(cleanPlace({ key: 'album/ab1', title: 'T', label: 'Álbum', artist: 'A', art: 'https://x.org/a.jpg', at: 5, malo: 1 }), { key: 'album/ab1', at: 5, title: 'T', label: 'Álbum', artist: 'A', art: 'https://x.org/a.jpg' });
  same([cleanPlace({ key: 'ajustes' }), cleanPlace({ key: 'javascript:1' }), cleanPlace({ key: 'albumes/1' }), cleanPlace(null)], [null, null, null, null]);
  same('art' in cleanPlace({ key: 'artista/x', art: 'http://x.org/a.jpg' }), false);
});
const UC = 'UCM9r1xn6s30OnlJWb-jc3Sw';
await test('reconoce los enlaces de un artista en cada plataforma', () => {
  const p = (u) => { const l = readLink(u); return l && [l.p, l.url, l.channel ?? l.handle ?? l.list ?? l.video ?? '']; };
  same(p(`https://music.youtube.com/channel/${UC}?si=x`), ['youtube', `https://www.youtube.com/channel/${UC}`, UC]);
  same(p('https://youtube.com/@Saven808?si=abc'), ['youtube', 'https://www.youtube.com/@Saven808', 'Saven808']);
  same(p('https://youtu.be/M7lc1UVf-VE?si=1'), ['youtube', 'https://www.youtube.com/watch?v=M7lc1UVf-VE', 'M7lc1UVf-VE']);
  same(p('https://music.youtube.com/playlist?list=OLAK5uy_abcdefg'), ['youtube', 'https://www.youtube.com/playlist?list=OLAK5uy_abcdefg', 'OLAK5uy_abcdefg']);
  same(p('Mira https://open.spotify.com/intl-es/artist/15UsO?si=9'), ['spotify', 'https://open.spotify.com/artist/15UsO', '']);
  same(p('soundcloud.com/jahseh-onfroy'), ['soundcloud', 'https://soundcloud.com/jahseh-onfroy', '']);
  same(p('https://audius.co/xxx'), ['audius', 'https://audius.co/xxx', 'xxx']);
  same(p('https://saven.es/?a=1'), ['web', 'https://saven.es/?a=1', '']);
  same([p('javascript:alert(1)'), p('hola'), p(''), p('https://a:b@saven.es'), p('https://youtube.com/')], [null, null, null, null, null]);
  same(p('https://spotify.com.malo.com/x')[0], 'web');
  const artist = (u) => isArtist(readLink(u));
  same(['https://open.spotify.com/intl-es/artist/15UsO?si=9', `https://youtube.com/channel/${UC}`, 'https://youtube.com/@Saven808?si=1', 'https://soundcloud.com/jahseh-onfroy?si=1', 'https://audius.co/xxx', 'https://music.apple.com/us/artist/1082533559'].map(artist), Array(6).fill(true));
  same(['https://open.spotify.com/playlist/1', 'https://youtu.be/M7lc1UVf-VE', 'https://www.youtube.com/playlist?list=PLabcdefghij', 'https://soundcloud.com/a/cancion', 'https://saven.es', 'xxxtentacion', 'bad bunny', 'A.D.I.D.A.S'].map(artist), Array(8).fill(false));
});
await test('ordena los enlaces de MusicBrainz y quita los que no sirven', () => {
  const r = (type, resource, ended = false) => ({ type, ended, url: { resource } });
  same(linksOf([r('wikidata', 'https://www.wikidata.org/wiki/Q1'), r('soundcloud', 'https://soundcloud.com/a'), r('official homepage', 'https://a.com/'), r('youtube', `https://www.youtube.com/channel/${UC}`), r('social network', 'https://twitter.com/viejo', true), r('free streaming', 'https://open.spotify.com/artist/1'), r('streaming', 'https://open.spotify.com/artist/1')]).map((l) => l.p), ['youtube', 'spotify', 'soundcloud', 'web']);
});
await test('lee los enlaces de una ficha de Wikidata', () => {
  const c = (value, rank = 'normal', qualifiers) => ({ rank, qualifiers, mainsnak: { datavalue: { value } } });
  same(linksOfClaims({ P3040: [c('viejo', 'normal', { P582: [1] }), c('nuevo')], P1902: [c('a1'), c('b2', 'preferred')], P2397: [c(UC)], P856: [c('javascript:alert(1)')], P2002: [c('malo', 'deprecated')], P2003: [{ rank: 'normal', mainsnak: { snaktype: 'novalue' } }] }).map((l) => l.url),
    [`https://www.youtube.com/channel/${UC}`, 'https://open.spotify.com/artist/b2', 'https://soundcloud.com/nuevo']);
});
await test('los perfiles se guardan solo con datos conocidos', () => {
  const p = cleanProfile({ id: 'abc123', name: ' X ', at: 1, readAt: 2, malo: 1, links: [{ url: 'https://audius.co/x', ref: 'eP9k7', malo: 1 }, { url: 'https://audius.co/x' }, { url: 'javascript:1' }, { url: 'https://youtube.com/@xxx', channel: UC }], videos: [['M7lc1UVf-VE', 'T', 'C', 'z'], ['malo', 'T'], 3], mbid: 'malo', songs: [['S', 'A', 100.4, 'malo'], ['V', 'A', null, 'M7lc1UVf-VE'], [], 'x'] });
  same(p, { id: 'abc123', name: 'X', at: 1, links: [{ p: 'audius', url: 'https://audius.co/x', handle: 'x', ref: 'eP9k7' }, { p: 'youtube', url: 'https://www.youtube.com/@xxx', handle: 'xxx', channel: UC }], videos: [['M7lc1UVf-VE', 'T', 'C']], readAt: 2, songs: [['S', 'A', 100], ['V', 'A', 0, 'M7lc1UVf-VE']], songsAt: 0 });
  same([cleanProfile(null), cleanProfile({ id: 'abc123', name: ' ' }), cleanProfile({ id: '../x', name: 'a' })], [null, null, null]);
});
await test('distingue un perfil de lo demás en cada plataforma, y saca su identificador', () => {
  const yes = { 'https://www.instagram.com/xxxtentacion/?hl=es': 'xxxtentacion', 'https://www.tiktok.com/@rosalia?lang=es': 'rosalia', 'https://twitter.com/quevedo': 'quevedo', 'https://m.soundcloud.com/hoke-music': 'hoke-music', 'https://www.deezer.com/es/artist/6705223': '6705223', 'https://music.apple.com/es/artist/quevedo/377761784?uo=4': '377761784', 'https://open.spotify.com/intl-es/artist/15UsO?si=1': '15UsO', 'https://hoke.bandcamp.com/': 'hoke', 'https://tidal.com/browse/artist/123': '123', [`https://music.youtube.com/channel/${UC}`]: UC };
  for (const [u, id] of Object.entries(yes)) {
    const l = readLink(u);
    same([l && isArtist(l), l && idOf(l), new RegExp(PROFILE[l.p]).test(u)], [true, id, true], u);
    same(readLink(l.url).url, l.url, u);
  }
  for (const u of ['https://www.instagram.com/p/abc/', 'https://www.instagram.com/explore', 'https://www.tiktok.com/@a/video/1', 'https://x.com/a/status/1', 'https://x.com/search?q=a', 'https://m.soundcloud.com/search/people?q=a', 'https://m.soundcloud.com/search', 'https://open.spotify.com/search/a/artists', 'https://www.deezer.com/search/a/artist', 'https://bandcamp.com/search?q=a', 'https://daily.bandcamp.com/', 'https://music.apple.com/es/album/x/1']) {
    const l = readLink(u);
    same([isArtist(l), !!PROFILE[l.p] && new RegExp(PROFILE[l.p]).test(u)], [false, false], u);
  }
});
await test('el catálogo no repite canciones ni cuenta lo que no lo es', () => {
  const r = (title, length = 100000, disambiguation) => ({ title, length, disambiguation, 'artist-credit': [{ name: 'A' }, { name: 'B' }] });
  same(cleanCatalog([r('SAD! (feat. X)'), r('SAD!'), r('SAD! (instrumental)'), r('Voz', 5000, 'interview'), r('changes'), r('')]), [['changes', 'A, B', 100], ['SAD!', 'A, B', 100]]);
  same([songKey('Look at Me! (Audio)'), songKey('(I Can’t)'), videoKeys('XXXTENTACION - SAD! (Official Video)').includes('sad'), videoKeys('Columbia - Quevedo (Video Oficial)').includes('columbia')], ['look at me', 'i can t', true, true]);
});
await test('un artista enseña lo de su canal y lo que falta de su catálogo', () => {
  const p = cleanProfile({ id: 'abc123', name: 'X', readAt: Date.now(), videos: [['M7lc1UVf-VE', 'X - Uno (Audio)', 'X']], songs: [['uno', 'X', 100], ['Dos', 'X, Y', 90], ['Tres', 'X', 80, 'GX8Hg6kWQYI'], ['Cuatro', 'X', 70]] });
  const { songs, videos, rest } = profileTracks(p, [{ title: 'Cuatro' }]);
  same([songs.length, videos.map((t) => t.id), rest.map((t) => [t.id, t.title])], [0, ['youtube:M7lc1UVf-VE'], [['youtube:GX8Hg6kWQYI', 'Tres'], ['find:x, y|dos', 'Dos']]]);
  same(cleanTrack(rest[1]).id, 'find:x, y|dos');
});

await test('separa sus canciones, sus videoclips y los demás vídeos', () => {
  const v = (n, title, artist, song) => [`video${String(n).padStart(6, '0')}`, title, artist, ...(song ? [1] : [])];
  const p = cleanProfile({ id: 'abc123', name: 'Saven808', readAt: Date.now(), videos: [v(1, 'SAVEN808 - ANA', 'saven808'), v(2, 'fendi (voicemail)', 'saven808'), v(3, 'Ana', 'Saven808', 1), v(4, 'Ana', 'Saven808', 1), v(5, 'SSJ2TRUNKS (feat. Manx)', 'Saven808', 1), v(6, 'SAVEN808 & MANX - SSJ2 TRUNKS . (PROD BY X)', 'saven808'), v(7, 'Saven808', 'Saven808', 1)], songs: [['Ana', 'Saven808', 1], ['Otra', 'Saven808', 1]] });
  const got = profileTracks(p);
  same(['songs', 'videos', 'clips', 'rest'].map((k) => got[k].map((t) => t.title)), [['Ana', 'SSJ2TRUNKS (feat. Manx)', 'Saven808'], ['fendi (voicemail)'], ['SAVEN808 - ANA', 'SAVEN808 & MANX - SSJ2 TRUNKS . (PROD BY X)'], ['Otra']]);
});
await test('reconoce la lista con todas las canciones de un artista', () => {
  const list = 'OLAK5uy_lVhS_U-Hjq_xlgwkJnjzequu7TzLRM2Ng';
  for (const u of [`https://music.youtube.com/watch?v=cefKY5O9t5I&list=${list}`, `https://music.youtube.com/playlist?list=${list}`, `https://music.youtube.com/watch?list=${list}&v=cefKY5O9t5I`]) same([new RegExp(SONGS).test(u), isSongs(readLink(u)), readLink(u).url], [true, true, `https://www.youtube.com/playlist?list=${list}`], u);
  for (const u of ['https://music.youtube.com/@saven808', 'https://music.youtube.com/watch?v=cefKY5O9t5I', 'https://music.youtube.com/watch?v=cefKY5O9t5I&list=RDAMVMcefKY5O9t5I', `https://music.youtube.com/channel/${UC}`]) same([new RegExp(SONGS).test(u), isSongs(readLink(u))], [false, false], u);
});
await test('distingue todas sus canciones de un disco suelto', () => {
  same(['Top songs', 'Album - Futuro', 'Videos', 'Single - A - B', ''].map(partOf), ['', 'Futuro', 'Vídeos', 'A - B', '']);
  const url = 'https://www.youtube.com/playlist?list=OLAK5uy_mfGU1Kj22O-NTbEcg7TBG9MpBwsznKdko';
  same([cleanLink({ url, part: 'Futuro' }).part, 'part' in cleanLink({ url }), 'part' in cleanLink({ url: 'https://soundcloud.com/a', part: 'x' })], ['Futuro', false, false]);
});
await test('en Spotify se busca el nombre, en el móvil y en el ordenador', () => {
  const { url } = FINDERS.spotify;
  same([url('Rosalía', 'Linux; Android 15 Mobile Safari'), url('Rosalía', 'Windows NT 10.0')], ['https://open.spotify.com/search/artists/Rosal%C3%ADa', 'https://open.spotify.com/search/Rosal%C3%ADa/artists']);
  same(new RegExp(PROFILE.spotify).test(url('x', 'Android')), false);
});

const bad = results.filter((r) => r.error);
document.getElementById('sum').textContent = bad.length ? `${bad.length} de ${results.length} fallan` : `Las ${results.length} pasan`;
window.testResults = { total: results.length, failed: bad };
