// Radio Browser: directorio abierto de emisoras. https://www.radio-browser.info
import { getJson, httpsOnly } from '../core/net.js';

let hosts = ['de1', 'fi1', 'de2'].map((h) => `https://${h}.api.radio-browser.info`);

async function call(path, params = {}) {
  const qs = new URLSearchParams({ hidebroken: true, order: 'clickcount', reverse: true, ...params });
  let last;
  for (const host of [...hosts]) {
    try {
      const data = await getJson(`${host}/json/${path}?${qs}`, { timeout: 7000 });
      hosts = [host, ...hosts.filter((h) => h !== host)]; // el que responde, primero
      return data;
    } catch (e) { last = e; }
  }
  throw last;
}

const names = new Intl.DisplayNames('es', { type: 'region' });
const country = (s) => { try { return names.of(s.countrycode); } catch { return s.country; } };

/** Solo https y sin HLS: es lo que todos los móviles reproducen en una web segura. */
export function toStation(s) {
  const url = httpsOnly(s.url_resolved || s.url);
  if (!url || s.hls || /\.m3u8(\?|$)/i.test(url)) return null;
  const tags = (s.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 2).join(', ');
  return {
    id: `radio:${s.stationuuid}`, src: 'radio', ref: s.stationuuid, live: true, dur: 0,
    title: (s.name || '').replace(/^[\s#*_-]+/, '').trim() || 'Emisora', artist: [country(s), tags].filter(Boolean).join(' · '),
    url, art: httpsOnly(s.favicon), link: httpsOnly(s.homepage),
  };
}

function clean(rows, limit) {
  const seen = new Set();
  return rows.map(toStation).filter((s) => s && !seen.has(s.url) && !seen.has(s.title.toLowerCase()) && seen.add(s.url) && seen.add(s.title.toLowerCase())).slice(0, limit);
}

export const radio = {
  // Se piden de más porque luego se descartan las que no son https.
  top: async (country, limit = 16) => clean(await call('stations/search', { countrycode: country, limit: limit * 5 }), limit),
  byTag: async (tag, country, limit = 14) => clean(await call('stations/search', { tag, countrycode: country, limit: limit * 4 }), limit),
  async search(text, limit = 20) {
    const byName = await call('stations/search', { name: text, limit: limit * 3 });
    const byTag = byName.length < 6 ? await call('stations/search', { tag: text.toLowerCase(), limit: limit * 2 }).catch(() => []) : [];
    return clean([...byName, ...byTag], limit);
  },
  /** El directorio pide avisar de cada escucha para ordenar por popularidad. */
  countClick: (ref) => { fetch(`${hosts[0]}/json/url/${encodeURIComponent(ref)}`).catch(() => {}); },
};
