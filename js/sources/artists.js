// Wikidata y MusicBrainz: bases de datos abiertas que dicen qué canales tiene cada artista.
import { getJson } from '../core/net.js';
import { readLink, CHANNEL, PLATFORMS } from '../core/links.js';

const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const order = Object.keys(PLATFORMS);
const sorted = (links) => links.sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p));

// ---------- Wikidata: responde rápido y trae el canal de YouTube ----------
const wiki = (params) => getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ ...params, format: 'json', origin: '*' })}`);
const FIELDS = {
  P2397: 'https://www.youtube.com/channel/$', P1902: 'https://open.spotify.com/artist/$', P3040: 'https://soundcloud.com/$', P2850: 'https://music.apple.com/artist/$', P3283: 'https://$.bandcamp.com/',
  P2722: 'https://www.deezer.com/artist/$', P4576: 'https://tidal.com/artist/$', P2003: 'https://www.instagram.com/$', P7085: 'https://www.tiktok.com/@$', P2002: 'https://x.com/$', P2013: 'https://www.facebook.com/$', P856: '$',
};

/** Enlaces de una ficha de Wikidata. De cada plataforma, el preferido o el primero que siga en uso. */
export function linksOfClaims(claims) {
  return sorted(Object.entries(FIELDS).map(([field, url]) => {
    const alive = (claims?.[field] ?? []).filter((c) => c.rank !== 'deprecated' && !c.qualifiers?.P582);
    const value = (alive.find((c) => c.rank === 'preferred') ?? alive[0])?.mainsnak?.datavalue?.value;
    return typeof value === 'string' ? readLink(url.replace('$', () => value)) : null;
  }).filter(Boolean));
}

async function fromWikidata(name) {
  const words = name.replace(/[^\p{L}\p{N}\s&'.$-]/gu, ' ').trim();
  const found = await wiki({ action: 'query', list: 'search', srsearch: `${words} haswbstatement:P434|P1902|P2397`, srlimit: 12 });
  const ids = (found.query?.search ?? []).map((x) => x.title);
  if (!ids.length) return [];
  const { entities = {} } = await wiki({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels|aliases|descriptions|claims', languages: 'es|en|mul' });
  return ids.map((id) => {
    const e = entities[id] ?? {};
    const names = [...Object.values(e.labels ?? {}), ...Object.values(e.aliases ?? {}).flat()].map((x) => x.value);
    const label = (e.labels?.es ?? e.labels?.mul ?? e.labels?.en)?.value ?? name;
    return { name: label, sub: (e.descriptions?.es ?? e.descriptions?.en)?.value ?? '', links: linksOfClaims(e.claims), same: names.some((n) => fold(n) === fold(name)) };
  }).filter((a) => a.same && a.links.some((l) => l.p !== 'web')).sort((a, b) => b.links.length - a.links.length).slice(0, 5);
}

// ---------- MusicBrainz: conoce a más gente, pero se satura a menudo ----------
let turn = 0;
/** Como mucho una pregunta por segundo: es lo que piden. Si está saturado, se insiste un poco. */
async function ask(path, params, tries = 4) {
  const at = Math.max(Date.now(), turn);
  turn = at + 1100;
  if (at > Date.now()) await new Promise((ok) => setTimeout(ok, at - Date.now()));
  try { return await getJson(`https://musicbrainz.org/ws/2/${path}?${new URLSearchParams({ ...params, fmt: 'json' })}`, { timeout: 8000 }); } catch (e) {
    if (tries <= 1 || e.status === 404 || navigator.onLine === false) throw e;
    turn = Math.max(turn, Date.now() + 1500);
    return ask(path, params, tries - 1);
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

export const artists = {
  /**
   * Quienes se llaman así: { people: [{ name, sub }], more }. Los que solo se parecen confunden más
   * que ayudan. `more` dice si queda por mirar en MusicBrainz (con `deep`).
   */
  async search(name, deep = false) {
    if (!deep) {
      const people = await fromWikidata(name).catch(() => []);
      if (people.length) return { people, more: true };
    }
    return { people: await fromMusicBrainz(name), more: false };
  },
  /** Los enlaces de uno de ellos. */
  links: async (person) => person.links ?? linksOf((await ask(`artist/${person.mbid}`, { inc: 'url-rels' })).relations),
  /** El canal que hay detrás de un @nombre, o null si Wikidata no lo tiene. */
  async channelOf(handle) {
    if (!/^[\w.-]+$/.test(handle)) return null;
    const query = `SELECT ?c WHERE { VALUES ?h { "${handle}" "${handle.toLowerCase()}" } ?a wdt:P11245 ?h ; wdt:P2397 ?c . } LIMIT 1`;
    const d = await getJson(`https://query.wikidata.org/sparql?${new URLSearchParams({ format: 'json', query })}`).catch(() => null);
    const channel = d?.results?.bindings?.[0]?.c?.value;
    return CHANNEL.test(channel ?? '') ? channel : null;
  },
};
