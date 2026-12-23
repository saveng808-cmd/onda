// YouTube: búsqueda con su API oficial. El vídeo suena siempre en su propio reproductor.
import { getJson } from '../core/net.js';
import { store } from '../core/store.js';

const API = 'https://www.googleapis.com/youtube/v3';
const ID = /^[\w-]{11}$/;
export const PRIVATE = 'No puedo leer esa lista. Si es privada, su dueño tiene que ponerla como «Oculta» o «Pública».';
const REFRESH_AFTER = 25 * 24 * 3600 * 1000; // sus normas piden no guardar datos más de 30 días

/** Saca el identificador de un enlace de YouTube, o null si no lo es. */
export function videoId(text) {
  let u;
  try { u = new URL(text.trim()); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com') id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
  return ID.test(id ?? '') ? id : null;
}

/** Identificador de una lista de YouTube o YouTube Music, o null. */
export function playlistId(text) {
  let u;
  try { u = new URL(text.trim()); } catch { return null; }
  if (!/^((www|m|music)\.)?(youtube\.com|youtu\.be)$/.test(u.hostname)) return null;
  const id = u.searchParams.get('list') ?? '';
  return /^[\w-]{2,60}$/.test(id) ? id : null;
}

/** Por qué no se puede traer una lista, o null si se puede intentar. */
export function cannotImport(id) {
  if (/^(WL|LL|LM)/.test(id) && id.length < 6) return 'Esa lista es solo tuya y YouTube no la enseña a nadie más. Pasa sus vídeos a una lista nueva «Oculta» y pega ese enlace.';
  if (/^RD(?!CLAK)/.test(id)) return 'Eso es un mix que YouTube inventa para cada persona. Guárdalo como lista y pega su enlace.';
  return null;
}

const plain = (s) => new DOMParser().parseFromString(s ?? '', 'text/html').documentElement.textContent;

const toTrack = (id, sn) => ({
  id: `youtube:${id}`, src: 'youtube', ref: id, title: plain(sn.title), artist: plain(sn.channelTitle), dur: 0,
  art: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, link: `https://www.youtube.com/watch?v=${id}`, ytAt: Date.now(),
});

function explain(err) {
  const reason = err.body?.error?.errors?.[0]?.reason ?? '';
  const text = err.body?.error?.message ?? '';
  if (/quota|rateLimit/i.test(reason)) return new Error('Has gastado las búsquedas de YouTube de hoy. Se renuevan mañana.');
  if (/API key not valid/i.test(text) || reason === 'keyInvalid') return new Error('YouTube no acepta la clave. Revísala en Ajustes.');
  if (err.status === 403) return new Error('La clave no tiene permiso para YouTube desde esta dirección. Revisa sus restricciones en Google Cloud.');
  return new Error('YouTube no responde ahora mismo.');
}

export const youtube = {
  get ready() { return !!store.settings.ytKey; },

  async search(q, limit = 15) {
    const p = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: limit, q, key: store.settings.ytKey });
    try {
      const data = await getJson(`${API}/search?${p}`);
      return (data.items ?? []).filter((i) => ID.test(i.id?.videoId ?? '')).map((i) => toTrack(i.id.videoId, i.snippet));
    } catch (e) { throw explain(e); }
  },

  /** Datos de un enlace pegado. No necesita clave. */
  async fromLink(id) {
    const watch = `https://www.youtube.com/watch?v=${id}`;
    try {
      const d = await getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`);
      return toTrack(id, { title: d.title, channelTitle: d.author_name });
    } catch (e) {
      if (e.status) throw new Error('Ese vídeo es privado, no existe o no deja verse fuera de YouTube.');
      throw new Error('YouTube no responde ahora mismo.');
    }
  },

  /** Lista entera con la clave: sin límite de vídeos y con su nombre. */
  async playlist(id) {
    try {
      const key = store.settings.ytKey;
      const info = await getJson(`${API}/playlists?${new URLSearchParams({ part: 'snippet', id, key })}`, { fresh: true });
      const tracks = [];
      let pageToken = '';
      do {
        const p = new URLSearchParams({ part: 'snippet', playlistId: id, maxResults: 50, key, ...(pageToken && { pageToken }) });
        const data = await getJson(`${API}/playlistItems?${p}`, { fresh: true });
        for (const { snippet: s } of data.items ?? []) {
          // Los vídeos borrados o privados vienen sin dueño.
          if (ID.test(s.resourceId?.videoId ?? '') && s.videoOwnerChannelTitle) tracks.push(toTrack(s.resourceId.videoId, { title: s.title, channelTitle: s.videoOwnerChannelTitle.replace(/ - Topic$/, '') }));
        }
        pageToken = data.nextPageToken ?? '';
      } while (pageToken && tracks.length < 2000);
      return { name: plain(info.items?.[0]?.snippet?.title) || 'Lista de YouTube', tracks };
    } catch (e) {
      if (e.status === 404) throw new Error(PRIVATE);
      throw explain(e);
    }
  },

  /** Nombre de una lista sin clave. Falla si es privada. */
  async playlistName(id) {
    try {
      const d = await getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/playlist?list=${id}`)}`);
      return d.title || 'Lista de YouTube';
    } catch (e) { throw new Error(e.status ? PRIVATE : 'YouTube no responde ahora mismo.'); }
  },

  /** Títulos de una tanda de vídeos sin clave. `step(hechos)` va avisando. */
  async titles(ids, step) {
    const out = new Array(ids.length);
    let next = 0;
    let done = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < ids.length) {
        const i = next++;
        out[i] = await this.fromLink(ids[i]).catch(() => null); // privado, borrado o que no deja verse fuera
        step(++done);
      }
    }));
    return out.filter(Boolean).map((t) => ({ ...t, artist: t.artist.replace(/ - Topic$/, '') }));
  },

  /** Renueva los títulos guardados hace más de 25 días. */
  async refreshSaved() {
    if (!this.ready) return;
    const old = new Set();
    for (const t of [...store.favs, ...store.history, ...store.lists.flatMap((l) => l.tracks)]) {
      if (t.src === 'youtube' && Date.now() - (t.ytAt ?? 0) > REFRESH_AFTER) old.add(t.ref);
    }
    const ids = [...old].slice(0, 200);
    const patches = new Map();
    for (let i = 0; i < ids.length; i += 50) {
      const p = new URLSearchParams({ part: 'snippet', id: ids.slice(i, i + 50).join(','), key: store.settings.ytKey });
      const data = await getJson(`${API}/videos?${p}`);
      for (const v of data.items ?? []) patches.set(`youtube:${v.id}`, toTrack(v.id, v.snippet));
    }
    if (patches.size) store.patchTracks(patches);
  },
};
