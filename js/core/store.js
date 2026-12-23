// Biblioteca y ajustes. Se guardan en este dispositivo; nada sale de aquí.
import { httpsOnly } from './net.js';

const PREFIX = 'onda.';
const HISTORY_MAX = 200;
const bus = new EventTarget();
const SOURCES = ['audius', 'archive', 'radio', 'local', 'youtube', 'find'];

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    bus.dispatchEvent(new CustomEvent('full'));
    return false;
  }
}

const asArray = (v) => (Array.isArray(v) ? v : []);
const DEFAULTS = { accent: 'verde', country: guessCountry(), ytKey: '', google: false, libSort: 'recientes', libGrid: false };

const db = {
  favs: asArray(read('favs', [])),
  lists: asArray(read('lists', [])),
  history: asArray(read('history', [])),
  searches: asArray(read('searches', [])),
  saved: asArray(read('saved', [])).map(cleanPlace).filter(Boolean),
  recents: asArray(read('recents', [])).map(cleanPlace).filter(Boolean),
  settings: { ...DEFAULTS, ...read('settings', {}) },
};

function guessCountry() {
  const region = (navigator.language || '').split('-')[1];
  return /^[A-Z]{2}$/i.test(region || '') ? region.toUpperCase() : 'ES';
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function commit(key) {
  write(key, db[key]);
  bus.dispatchEvent(new CustomEvent('change', { detail: key }));
}

/** Un disco, artista, lista o género: lo justo para volver a enseñarlo. `key` es su dirección. */
export function cleanPlace(p) {
  if (!p || typeof p.key !== 'string' || !/^(disco|album|artista|genero|lista|favoritas|emisoras|mp3|historial)(\/|$)/.test(p.key)) return null;
  const out = { key: p.key.slice(0, 300), at: Number.isFinite(p.at) ? p.at : Date.now() };
  for (const k of ['title', 'label', 'artist', 'year']) if (typeof p[k] === 'string' && p[k]) out[k] = p[k].slice(0, 200);
  for (const k of ['art', 'art2']) { const u = httpsOnly(p[k]); if (u) out[k] = u; }
  if (p.concert === true) out.concert = true;
  return out;
}

/** Deja una canción solo con campos conocidos y direcciones seguras. */
export function cleanTrack(t) {
  if (!t || typeof t !== 'object' || !SOURCES.includes(t.src)) return null;
  const text = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
  const ref = text(t.ref);
  if (!ref) return null;
  const out = {
    id: `${t.src}:${ref}`,
    src: t.src,
    ref,
    title: text(t.title) || 'Sin título',
    artist: text(t.artist),
    dur: Number.isFinite(t.dur) && t.dur > 0 ? Math.round(t.dur) : 0,
  };
  for (const key of ['url', 'art', 'art2', 'artBig', 'link']) {
    const u = httpsOnly(t[key]);
    if (u) out[key] = u;
  }
  for (const key of ['album', 'artistRef', 'albumRef']) if (text(t[key])) out[key] = text(t[key]);
  if (t.live === true) out.live = true;
  if (t.concert === true) out.concert = true;
  if (Number.isFinite(t.ytAt)) out.ytAt = t.ytAt;
  if (t.want && text(t.want.title)) out.want = { title: text(t.want.title), artist: text(t.want.artist), dur: Number(t.want.dur) > 0 ? Math.round(t.want.dur) : 0 };
  // Estas dos fuentes suenan desde su propia dirección: sin ella no sirven.
  if ((t.src === 'archive' || t.src === 'radio') && !out.url) return null;
  return out;
}

export const store = {
  on(type, fn) { bus.addEventListener(type, fn); return () => bus.removeEventListener(type, fn); },

  get favs() { return db.favs; },
  get lists() { return db.lists; },
  get history() { return db.history; },
  get searches() { return db.searches; },
  get settings() { return db.settings; },

  set(key, value) {
    db.settings[key] = value;
    commit('settings');
  },

  isFav: (id) => db.favs.some((t) => t.id === id),
  toggleFav(track) {
    const i = db.favs.findIndex((t) => t.id === track.id);
    if (i >= 0) db.favs.splice(i, 1);
    else db.favs.unshift(cleanTrack(track));
    commit('favs');
    return i < 0;
  },

  list: (id) => db.lists.find((l) => l.id === id) ?? null,
  /** `yt`: identificador de la lista de YouTube de la que viene, para poder actualizarla. */
  createList(name, tracks = [], { yt } = {}) {
    const seen = new Set();
    const list = { id: newId(), name: name.trim().slice(0, 80) || 'Lista nueva', tracks: tracks.map(cleanTrack).filter((t) => t && !seen.has(t.id) && seen.add(t.id)) };
    if (yt) list.yt = yt;
    db.lists.unshift(list);
    commit('lists');
    return list;
  },
  renameList(id, name) {
    const list = this.list(id);
    if (!list || !name.trim()) return;
    list.name = name.trim().slice(0, 80);
    commit('lists');
  },
  /** Borra la lista y devuelve una función que la recupera. */
  deleteList(id) {
    const i = db.lists.findIndex((l) => l.id === id);
    if (i < 0) return () => {};
    const [list] = db.lists.splice(i, 1);
    commit('lists');
    return () => { db.lists.splice(Math.min(i, db.lists.length), 0, list); commit('lists'); };
  },
  /** Devuelve false si la canción ya estaba. */
  addToList(id, track) {
    const list = this.list(id);
    if (!list || list.tracks.some((t) => t.id === track.id)) return false;
    list.tracks.push(cleanTrack(track));
    commit('lists');
    return true;
  },
  /** Añade varias de golpe; devuelve cuántas eran nuevas. */
  addAllToList(id, tracks) {
    const list = this.list(id);
    if (!list) return 0;
    const seen = new Set(list.tracks.map((t) => t.id));
    const fresh = tracks.map(cleanTrack).filter((t) => t && !seen.has(t.id) && seen.add(t.id));
    list.tracks.push(...fresh);
    commit('lists');
    return fresh.length;
  },
  /** Cambia unas canciones por otras (Map id → canción) en listas y favoritas, en su mismo sitio. */
  replaceTracks(changes) {
    const swap = (tracks) => {
      const seen = new Set();
      return tracks.map((t) => cleanTrack(changes.get(t.id)) ?? t).filter((t) => !seen.has(t.id) && seen.add(t.id));
    };
    for (const [key, touched] of [['favs', db.favs.some((t) => changes.has(t.id))], ['lists', db.lists.some((l) => l.tracks.some((t) => changes.has(t.id)))]]) {
      if (!touched) continue;
      if (key === 'favs') db.favs = swap(db.favs);
      else for (const l of db.lists) l.tracks = swap(l.tracks);
      commit(key);
    }
  },
  removeFromList(id, trackId) {
    const list = this.list(id);
    if (!list) return;
    list.tracks = list.tracks.filter((t) => t.id !== trackId);
    commit('lists');
  },
  moveInList(id, from, to) {
    const list = this.list(id);
    if (!list) return;
    const [t] = list.tracks.splice(from, 1);
    if (t) list.tracks.splice(to, 0, t);
    commit('lists');
  },

  /** Discos y artistas guardados en la biblioteca. */
  get saved() { return db.saved; },
  isSaved: (key) => db.saved.some((p) => p.key === key),
  toggleSaved(place) {
    const i = db.saved.findIndex((p) => p.key === place.key);
    if (i >= 0) db.saved.splice(i, 1);
    else db.saved.unshift(cleanPlace({ ...place, at: Date.now() }));
    commit('saved');
    return i < 0;
  },
  /** Lo último que se ha puesto: discos, artistas, listas… */
  get recents() { return db.recents; },
  visit(place) {
    const p = cleanPlace({ ...place, at: Date.now() });
    if (!p) return;
    db.recents = [p, ...db.recents.filter((x) => x.key !== p.key)].slice(0, 60);
    commit('recents');
  },

  addHistory(track) {
    db.history = [cleanTrack(track), ...db.history.filter((t) => t.id !== track.id)].filter(Boolean).slice(0, HISTORY_MAX);
    commit('history');
  },
  clearHistory() { db.history = []; db.recents = []; commit('history'); commit('recents'); },

  addSearch(q) {
    db.searches = [q, ...db.searches.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 8);
    commit('searches');
  },
  clearSearches() { db.searches = []; commit('searches'); },

  /** Cambia los datos guardados de una canción allí donde aparezca. */
  patchTracks(patches) {
    const fix = (t) => (patches.has(t.id) ? cleanTrack({ ...t, ...patches.get(t.id) }) : t);
    db.favs = db.favs.map(fix);
    db.history = db.history.map(fix);
    for (const l of db.lists) l.tracks = l.tracks.map(fix);
    for (const key of ['favs', 'history', 'lists']) commit(key);
  },

  queue: () => read('queue', {}),
  saveQueue: (q) => write('queue', q),
  position: () => read('position', 0),
  savePosition: (s) => write('position', Math.floor(s) || 0),

  /** La clave de YouTube no se incluye a propósito: es personal. */
  exportData() {
    return JSON.stringify({ app: 'onda', version: 1, favs: db.favs, lists: db.lists, saved: db.saved, history: db.history }, null, 1);
  },
  /** Suma la copia a lo que ya hay, sin borrar nada. */
  importData(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('Ese archivo no es una copia de Onda.'); }
    if (data?.app !== 'onda') throw new Error('Ese archivo no es una copia de Onda.');
    const merge = (mine, theirs) => {
      const seen = new Set(mine.map((t) => t.id));
      return [...mine, ...asArray(theirs).map(cleanTrack).filter((t) => t && !seen.has(t.id) && seen.add(t.id))];
    };
    db.favs = merge(db.favs, data.favs);
    db.history = merge(db.history, data.history).slice(0, HISTORY_MAX);
    const have = new Set(db.saved.map((p) => p.key));
    db.saved.push(...asArray(data.saved).map(cleanPlace).filter((p) => p && !have.has(p.key) && have.add(p.key)));
    let added = 0;
    for (const l of asArray(data.lists)) {
      if (!l || typeof l.id !== 'string' || typeof l.name !== 'string') continue;
      const mine = this.list(l.id);
      if (mine) mine.tracks = merge(mine.tracks, l.tracks);
      else { db.lists.push({ id: l.id.slice(0, 40), name: l.name.slice(0, 80), tracks: merge([], l.tracks), ...(/^[\w-]{10,60}$/.test(l.yt ?? '') && { yt: l.yt }) }); added++; }
    }
    for (const key of ['favs', 'history', 'lists', 'saved']) commit(key);
    return { lists: added, favs: db.favs.length };
  },
};
