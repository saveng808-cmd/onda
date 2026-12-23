// Internet Archive: solo dos colecciones con permiso para escucharse gratis,
// los conciertos de "etree" y los sellos de internet ("netlabels").
import { getJson } from '../core/net.js';

const FIELDS = 'identifier,title,creator,date,year,collection';
const one = (v) => (Array.isArray(v) ? v[0] : v) ?? '';

const query = async (q, { rows = 20, sort = 'downloads desc' } = {}) => {
  const p = new URLSearchParams({ q, rows, output: 'json' });
  p.append('fl[]', FIELDS);
  p.append('sort[]', sort);
  const data = await getJson(`https://archive.org/advancedsearch.php?${p}`, { timeout: 20000 });
  return (data.response?.docs ?? []).map(toItem);
};

export function toItem(d) {
  const live = [].concat(d.collection ?? []).includes('etree');
  // "Grupo Live at Sala on 1977-05-08" se lee mejor como sala, grupo y fecha.
  const show = live && one(d.title).match(/^.+? Live at (.+?) on (\d{4})-(\d\d)-(\d\d)$/);
  return {
    kind: 'archive', concert: live, ref: d.identifier, title: show?.[1] || one(d.title) || d.identifier, artist: one(d.creator),
    note: live ? 'Concierto' : 'Disco', year: show ? `${+show[4]}/${+show[3]}/${show[2]}` : String(d.year ?? one(d.date).slice(0, 4) ?? ''),
    art: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
  };
}

/** Cada palabra tiene que aparecer en el título o en el artista. */
export function luceneQuery(text, collections = ['etree', 'netlabels']) {
  const words = text.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !/^(AND|OR|NOT)$/.test(w)).slice(0, 8);
  if (!words.length) return null;
  const where = collections.map((c) => `collection:${c}`).join(' OR ');
  return `(${where}) AND format:MP3 AND ${words.map((w) => `(title:${w} OR creator:${w})`).join(' AND ')}`;
}

export function seconds(len) {
  if (!len) return 0;
  if (!String(len).includes(':')) return Math.round(parseFloat(len)) || 0;
  return String(len).split(':').reduce((acc, part) => acc * 60 + (parseFloat(part) || 0), 0);
}

const QUALITY = ['VBR MP3', '320Kbps MP3', '256Kbps MP3', '192Kbps MP3', '160Kbps MP3', '128Kbps MP3', 'MP3', '64Kbps MP3'];
const rank = (f) => { const i = QUALITY.indexOf(f.format); return i < 0 ? 50 : i; };

/** Un MP3 por canción, en el orden del disco. */
export function pickFiles(files) {
  const best = new Map();
  for (const f of files ?? []) {
    if (!/\.mp3$/i.test(f.name) || f.private === 'true') continue;
    const key = f.name.replace(/(_vbr|_64kb|_128kb)?\.mp3$/i, '').toLowerCase();
    if (!best.has(key) || rank(f) < rank(best.get(key))) best.set(key, f);
  }
  return [...best.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

export function toTracks(id, meta, files) {
  const item = toItem({ ...meta, identifier: id });
  const album = [item.title, item.concert && item.year].filter(Boolean).join(', ');
  return pickFiles(files).map((f) => ({
    id: `archive:${id}/${f.name}`, src: 'archive', ref: `${id}/${f.name}`,
    title: one(f.title) || f.name.replace(/\.mp3$/i, '').replace(/_/g, ' '),
    artist: one(f.artist) || one(f.creator) || one(meta.creator), album, albumRef: id, dur: seconds(f.length), concert: item.concert,
    url: `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
    art: `https://archive.org/services/img/${encodeURIComponent(id)}`,
    link: `https://archive.org/details/${encodeURIComponent(id)}`,
  }));
}

/**
 * "stream_only" = se puede escuchar pero no descargar, que es justo lo que hace Onda.
 * Cualquier otra restricción (préstamos, etc.) se respeta.
 */
export const canStream = (meta) => one(meta['access-restricted-item']) !== 'true' || [].concat(meta.collection ?? []).includes('stream_only');

export const archive = {
  async search(text, rows = 20) {
    const q = luceneQuery(text);
    return q ? query(q, { rows }) : [];
  },
  /** Los conciertos más escuchados de la semana, uno por grupo. */
  async concerts(rows = 14) {
    const seen = new Set();
    const all = await query('collection:etree AND format:MP3', { rows: rows * 8, sort: 'week desc' });
    return all.filter((d) => !seen.has(d.artist) && seen.add(d.artist)).slice(0, rows);
  },
  labels: (rows = 14) => query('collection:netlabels AND format:MP3 AND mediatype:audio', { rows, sort: 'week desc' }),
  async item(id) {
    const d = await getJson(`https://archive.org/metadata/${encodeURIComponent(id)}`, { timeout: 20000 });
    if (!d.metadata || d.is_dark) throw new Error('Internet Archive ya no tiene este disco.');
    return {
      ...toItem({ ...d.metadata, identifier: id }),
      link: `https://archive.org/details/${encodeURIComponent(id)}`,
      tracks: canStream(d.metadata) ? toTracks(id, d.metadata, d.files) : [],
    };
  },
};
