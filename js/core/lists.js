// Lee listas de otros sitios: la descarga de datos de Spotify (ZIP o JSON), un CSV o texto.
// Todo devuelve lo mismo: [{ name, songs: [{ title, artist, album, dur }] }].

const text = (v) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');
const song = (title, artist, album, dur) => (text(title) ? { title: text(title), artist: text(artist), album: text(album), dur: Number(dur) > 0 ? Math.round(Number(dur)) : 0 } : null);

/** Archivos de "Descargar tus datos" de Spotify: Playlist1.json, Playlist2.json, YourLibrary.json. */
export function fromSpotifyJson(data) {
  const out = [];
  for (const l of Array.isArray(data?.playlists) ? data.playlists : []) {
    const items = Array.isArray(l.items) ? l.items : [];
    const songs = items.map(({ track, localTrack } = {}) => {
      const t = track ?? localTrack;
      return t && song(t.trackName, t.artistName, t.albumName);
    }).filter(Boolean);
    if (songs.length) out.push({ name: text(l.name) || 'Lista de Spotify', songs });
  }
  if (Array.isArray(data?.tracks)) {
    const songs = data.tracks.map((t) => t && song(t.track ?? t.trackName, t.artist ?? t.artistName, t.album ?? t.albumName)).filter(Boolean);
    if (songs.length) out.push({ name: 'Me gusta de Spotify', songs });
  }
  return out;
}

/** Filas de un CSV, con comillas, saltos dentro de las comillas y coma, punto y coma o tabulador. */
export function parseCsv(raw) {
  const s = raw.replace(/^\uFEFF/, '');
  const head = s.split('\n', 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const COLUMNS = {
  title: /^(track|song|canci[oó]n|t[ií]tulo)?\s*(name|title|nombre)?$/i,
  artist: /^(track )?artist(s|a|as)?\s*(name)?(\(s\))?$/i,
  album: /^([aá]lbum)\s*(name|title)?$/i,
  dur: /^(track )?(duration|duraci[oó]n)\s*(\(?ms\)?)?$/i,
  list: /^(playlist|lista)\s*(name)?$/i,
};

/** CSV de Exportify, TuneMyMusic, Soundiiz y parecidos. null si no tiene columnas conocidas. */
export function fromCsv(raw, name) {
  const [head, ...rows] = parseCsv(raw);
  if (!head) return null;
  const at = {};
  for (const [key, re] of Object.entries(COLUMNS)) at[key] = head.findIndex((c) => c.trim() && re.test(c.trim()));
  if (at.title < 0 || at.artist < 0) return null;
  const lists = new Map();
  for (const r of rows) {
    // Las duraciones llegan en milisegundos, en segundos o como 3:25.
    const d = (r[at.dur] ?? '').trim();
    const dur = /^\d+:\d+/.test(d) ? d.split(':').reduce((a, x) => a * 60 + Number(x), 0) : Number(d) > 10000 ? Number(d) / 1000 : Number(d);
    const s = song(r[at.title], (r[at.artist] ?? '').replace(/\s*;\s*/g, ', '), r[at.album], dur);
    if (!s) continue;
    const l = text(r[at.list]) || name;
    if (!lists.has(l)) lists.set(l, []);
    lists.get(l).push(s);
  }
  return [...lists].map(([n, songs]) => ({ name: n, songs }));
}

/** Una canción por línea: "Artista - Canción". Vale con números delante y con guion o tabulador. */
export function fromText(raw, name) {
  const songs = raw.split(/\r?\n/).map((line) => {
    const clean = line.replace(/^\s*(?:\d{1,4}[.)]\s+|[-•*]\s+)/, '').trim();
    if (!clean || /^https?:\/\//.test(clean)) return null;
    const [a, ...b] = clean.split(/\s+[-–—]\s+|\t+/);
    return b.length ? song(b.join(' - '), a) : song(clean, '');
  }).filter(Boolean);
  return songs.length ? [{ name, songs }] : [];
}

/** Saca de un ZIP los archivos que interesan, sin librerías. */
export async function unzip(blob, wanted) {
  const buf = await blob.arrayBuffer();
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Ese ZIP está dañado.');
  let at = v.getUint32(end + 16, true);
  const files = [];
  for (let n = v.getUint16(end + 10, true); n > 0 && v.getUint32(at, true) === 0x02014b50; n--) {
    const [size, nameLen, extra, comment] = [v.getUint32(at + 20, true), v.getUint16(at + 28, true), v.getUint16(at + 30, true), v.getUint16(at + 32, true)];
    const name = new TextDecoder().decode(new Uint8Array(buf, at + 46, nameLen));
    if (wanted(name.split('/').pop())) {
      const local = v.getUint32(at + 42, true);
      const data = new Blob([new Uint8Array(buf, local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), size)]);
      const packed = v.getUint16(at + 10, true) === 8;
      files.push({ name: name.split('/').pop(), text: await new Response(packed ? data.stream().pipeThrough(new DecompressionStream('deflate-raw')) : data).text() });
    }
    at += 46 + nameLen + extra + comment;
  }
  return files;
}

const SPOTIFY_FILE = /^(playlist\d*|yourlibrary)\.json$/i;

/** Lee cualquier archivo de los admitidos y devuelve sus listas. */
export async function readLists(file) {
  const base = file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim() || 'Lista importada';
  const json = (s) => { try { return JSON.parse(s); } catch { throw new Error('Ese archivo está dañado o no es de Spotify.'); } };
  const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  let lists;
  if (magic[0] === 0x50 && magic[1] === 0x4b) lists = (await unzip(file, (n) => SPOTIFY_FILE.test(n))).flatMap((f) => fromSpotifyJson(json(f.text)));
  else {
    const raw = await file.text();
    lists = /^\s*[{[]/.test(raw) ? fromSpotifyJson(json(raw)) : fromCsv(raw, base) ?? (/\.csv$/i.test(file.name) ? [] : fromText(raw, base));
  }
  if (!lists.length) throw new Error('No encuentro listas en ese archivo.');
  return lists;
}

// ---------- Comparar canciones ----------
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** "Tití Me Preguntó (feat. X) - Remastered 2011" → "titi me pregunto" */
export const bareTitle = (s) => plain(s)
  .replace(/[([]\s*(feat|ft|with|con|official|video|audio|lyrics?|letra|remaster(ed|izado)?|\d{4} remaster)\b[^)\]]*[)\]]/g, ' ')
  .replace(/\s[-–]\s*(\d{4}\s*)?(remaster(ed|izado)?|single version|album version|radio edit)\b.*$/, ' ')
  .replace(/\s(feat|ft)\.?\s.*$/, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const people = (s) => plain(s).split(/\s*(?:,|;|&|\sfeat\.?\s|\sft\.?\s|\sx\s|\sy\s|\sand\s)\s*/).map((p) => p.replace(/[^\p{L}\p{N}]+/gu, '')).filter(Boolean);

/** true solo si es la misma canción y del mismo artista: mejor no encontrarla que poner una copia. */
export function sameSong(want, got) {
  const title = bareTitle(want.title);
  if (!title || !want.artist) return false;
  const mine = people(want.artist);
  const theirs = people(got.artist);
  if (!theirs.some((p) => mine.includes(p))) return false;
  // A veces el título lleva también el artista: "deadmau5 - Strobe".
  const names = [bareTitle(got.title), bareTitle(got.title.replace(/^.*?\s[-–]\s/, ''))];
  if (!names.includes(title)) return false;
  return !want.dur || !got.dur || Math.abs(want.dur - got.dur) <= 12;
}
