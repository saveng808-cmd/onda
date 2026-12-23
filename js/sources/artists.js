// Quién es cada artista, qué perfiles tiene y qué canciones ha sacado.
// Wikidata y MusicBrainz son bases de datos abiertas; iTunes solo dice cuál es su página en Apple Music.
import { getJson } from '../core/net.js';
import { readLink, idOf, isArtist, CHANNEL, PLATFORMS } from '../core/links.js';
import { bareTitle } from '../core/lists.js';

export const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const order = Object.keys(PLATFORMS);
const sorted = (links) => links.sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p));

// ---------- Wikidata: responde rápido y trae el canal de YouTube ----------
const wiki = (params) => getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ ...params, format: 'json', origin: '*' })}`);
const FIELDS = {
  P2397: ['youtube', 'https://www.youtube.com/channel/$'], P1902: ['spotify', 'https://open.spotify.com/artist/$'], P3040: ['soundcloud', 'https://soundcloud.com/$'], P2850: ['apple', 'https://music.apple.com/artist/$'],
  P3283: ['bandcamp', 'https://$.bandcamp.com/'], P2722: ['deezer', 'https://www.deezer.com/artist/$'], P4576: ['tidal', 'https://tidal.com/artist/$'], P2003: ['instagram', 'https://www.instagram.com/$'],
  P7085: ['tiktok', 'https://www.tiktok.com/@$'], P2002: ['x', 'https://x.com/$'], P2013: ['facebook', 'https://www.facebook.com/$'], P856: ['web', '$'],
};
/** De un dato de la ficha, el preferido o el primero que siga en uso. */
function valueOf(claims, field) {
  const alive = (claims?.[field] ?? []).filter((c) => c.rank !== 'deprecated' && !c.qualifiers?.P582);
  const value = (alive.find((c) => c.rank === 'preferred') ?? alive[0])?.mainsnak?.datavalue?.value;
  return typeof value === 'string' ? value : null;
}

/** Enlaces de una ficha de Wikidata. */
export function linksOfClaims(claims) {
  return sorted(Object.entries(FIELDS).map(([field, [, url]]) => {
    const value = valueOf(claims, field);
    return value ? readLink(url.replace('$', () => value)) : null;
  }).filter(Boolean));
}

/** Las personas o grupos que da una búsqueda de Wikidata. */
async function people(srsearch, limit) {
  const found = await wiki({ action: 'query', list: 'search', srsearch, srlimit: limit });
  const ids = (found.query?.search ?? []).map((x) => x.title);
  if (!ids.length) return [];
  const { entities = {} } = await wiki({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels|aliases|descriptions|claims', languages: 'es|en|mul' });
  return ids.map((id) => {
    const e = entities[id] ?? {};
    return {
      name: (e.labels?.es ?? e.labels?.mul ?? e.labels?.en)?.value ?? '', sub: (e.descriptions?.es ?? e.descriptions?.en)?.value ?? '',
      names: [...Object.values(e.labels ?? {}), ...Object.values(e.aliases ?? {}).flat()].map((x) => fold(x.value)),
      links: linksOfClaims(e.claims), mbid: valueOf(e.claims, 'P434') ?? undefined,
    };
  });
}

async function fromWikidata(name) {
  const words = name.replace(/[^\p{L}\p{N}\s&'.$-]/gu, ' ').trim();
  if (!words) return [];
  const all = await people(`${words} haswbstatement:P434|P1902|P2397`, 12);
  return all.filter((a) => a.names.includes(fold(name)) && a.links.some((l) => l.p !== 'web')).sort((a, b) => b.links.length - a.links.length).slice(0, 5);
}

// ---------- MusicBrainz: conoce a más gente y todas sus canciones, pero se satura a menudo ----------
let turn = 0;
/** Como mucho una pregunta por segundo: es lo que piden. Si está saturado, se espera cada vez más. */
async function ask(path, params, tries = 4, wait = 1500) {
  const at = Math.max(Date.now(), turn);
  turn = at + 1100;
  if (at > Date.now()) await new Promise((ok) => setTimeout(ok, at - Date.now()));
  try { return await getJson(`https://musicbrainz.org/ws/2/${path}?${new URLSearchParams({ ...params, fmt: 'json' })}`, { timeout: 8000 }); } catch (e) {
    if (tries <= 1 || e.status === 404 || navigator.onLine === false) throw e;
    turn = Math.max(turn, Date.now() + wait);
    return ask(path, params, tries - 1, wait * 2);
  }
}

/** Enlaces útiles de una ficha de MusicBrainz, sin repetir y en orden. */
export function linksOf(relations) {
  const seen = new Set();
  return sorted((relations ?? []).filter((r) => !r.ended).map((r) => {
    const l = readLink(r.url?.resource ?? '');
    return l && (l.p !== 'web' || r.type === 'official homepage') ? l : null;
  }).filter((l) => l && !seen.has(l.url) && seen.add(l.url)));
}

async function fromMusicBrainz(name) {
  const q = name.replace(/["\\]/g, ' ').trim();
  const { artists = [] } = await ask('artist', { query: `artist:"${q}" OR alias:"${q}"`, limit: 15 });
  const same = (a) => fold(a.name) === fold(name);
  return artists.filter((a) => a.score >= 60 && (same(a) || a.aliases?.some(same))).sort((a, b) => same(b) - same(a) || b.score - a.score).slice(0, 5)
    .map((a) => ({ mbid: a.id, name: a.name, sub: [a.disambiguation, a.area?.name, a['life-span']?.begin?.slice(0, 4)].filter(Boolean).join(' · ') }));
}
const fromCard = async (mbid, tries) => linksOf((await ask(`artist/${mbid}`, { inc: 'url-rels' }, tries)).relations);

/** Clave para saber si dos títulos son la misma canción, sin paréntesis ni «feat.». */
export const songKey = (title) => bareTitle(title.replace(/[([][^)\]]*[)\]]/g, ' ')) || bareTitle(title);
/** Las claves de un vídeo: su título suele llevar también el artista, delante o detrás. */
export const videoKeys = (title) => { const cut = title.split(/\s[-–—|]+\s/); return [title, ...cut, cut.slice(1).join(' - ')].filter(Boolean).map(songKey); };

const NOT_A_SONG = /\b(instrumental|a ?cap+ella|karaoke|snippet|clip|commentary|interview|voice memo|skit|entrevista)\b/i;
/** Suma grabaciones a su catálogo, sin repetir versiones: [título, artistas, segundos]. */
export function cleanCatalog(recordings, had = []) {
  const out = new Map(had.map((s) => [songKey(s[0]), s]));
  for (const r of recordings) {
    const key = songKey(r.title ?? '');
    if (!key || NOT_A_SONG.test(`${r.title} ${r.disambiguation ?? ''}`)) continue;
    const song = [r.title, (r['artist-credit'] ?? []).map((a) => a.name).join(', '), Math.round((r.length ?? 0) / 1000)];
    // De las repetidas, la de título más limpio: suele ser la original.
    const old = out.get(key);
    if (!old || (!old[3] && song[0].length < old[0].length)) out.set(key, song);
  }
  return [...out.values()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
}

export const artists = {
  /**
   * Quienes se llaman así: { people: [{ name, sub, links, mbid }], more }. Los que solo se parecen
   * confunden más que ayudan. `more` dice si queda por mirar en MusicBrainz (con `deep`).
   */
  async search(name, deep = false) {
    if (!deep) {
      const found = await fromWikidata(name).catch(() => []);
      if (found.length) return { people: found, more: true };
    }
    return { people: await fromMusicBrainz(name), more: false };
  },
  /** Solo los muy conocidos, y al momento: para ofrecerlos mientras se busca. */
  known: fromWikidata,
  /** Los enlaces de uno de ellos. */
  links: async (person) => person.links ?? fromCard(person.mbid),

  /** De quién es un perfil: { links, mbid } o null. Con uno solo salen todos los demás. */
  async byLink(l) {
    const id = idOf(l);
    const field = Object.keys(FIELDS).find((f) => FIELDS[f][0] === l.p);
    // De un canal puede saberse solo su @nombre.
    const is = l.p === 'youtube' && !id && l.handle ? [`P11245=${l.handle}`, `P11245=${l.handle.toLowerCase()}`] : id && field ? [`${field}=${id}`] : [];
    if (is.length && !/["|\\\s]/.test(is[0])) {
      const [one] = await people(`haswbstatement:${is.join('|')}`, 1).catch(() => []);
      if (one) return one;
    }
    if (!isArtist(l)) return null;
    const url = l.channel ? `https://www.youtube.com/channel/${l.channel}` : l.url;
    const card = await ask('url', { resource: url, inc: 'artist-rels' }, 2).catch(() => null);
    const mbid = card?.relations?.find((r) => r.artist)?.artist.id;
    return mbid ? { mbid, links: await fromCard(mbid, 3).catch(() => []) } : null;
  },

  /** Cien de las canciones que ha sacado, también con otros: { recordings, next }. `next` es 0 al acabar. */
  async catalog(mbid, offset = 0) {
    const d = await ask('recording', { query: `arid:${mbid} AND status:official AND video:false`, limit: 100, offset });
    return { recordings: d.recordings ?? [], next: offset + 100 < Math.min(d.count, 1500) ? offset + 100 : 0 };
  },

  /** Candidatos en Apple Music: [{ name, sub, link }]. */
  async apple(name) {
    const country = new Intl.Locale(navigator.language || 'es-ES').region ?? 'ES';
    const d = await getJson(`https://itunes.apple.com/search?${new URLSearchParams({ term: name, entity: 'musicArtist', limit: 12, country })}`);
    const all = (d.results ?? []).map((a) => ({ name: a.artistName, sub: a.primaryGenreName ?? '', link: readLink(a.artistLinkUrl ?? '') })).filter((a) => a.link);
    const same = all.filter((a) => fold(a.name) === fold(name));
    return (same.length ? same : all).slice(0, 6);
  },

  /** El canal que hay detrás de un @nombre, o null si Wikidata no lo tiene. */
  async channelOf(handle) {
    if (!/^[\w.-]+$/.test(handle)) return null;
    const query = `SELECT ?c WHERE { VALUES ?h { "${handle}" "${handle.toLowerCase()}" } ?a wdt:P11245 ?h ; wdt:P2397 ?c . } LIMIT 1`;
    const d = await getJson(`https://query.wikidata.org/sparql?${new URLSearchParams({ format: 'json', query })}`).catch(() => null);
    const channel = d?.results?.bindings?.[0]?.c?.value;
    return CHANNEL.test(channel ?? '') ? channel : null;
  },
};
