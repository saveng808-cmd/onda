// Pruebas de la lógica, sin red. Abre http://localhost:4173/tests/index.html
import { Queue } from '../js/core/queue.js';
import { readTags, fromFileName } from '../js/core/id3.js';
import { cleanTrack } from '../js/core/store.js';
import { httpsOnly } from '../js/core/net.js';
import { toTrack as fromAudius } from '../js/sources/audius.js';
import { luceneQuery, seconds, pickFiles, toTracks, canStream, toItem } from '../js/sources/archive.js';
import { toStation } from '../js/sources/radio.js';
import { videoId } from '../js/sources/youtube.js';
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

const bad = results.filter((r) => r.error);
document.getElementById('sum').textContent = bad.length ? `${bad.length} de ${results.length} fallan` : `Las ${results.length} pasan`;
window.testResults = { total: results.length, failed: bad };
