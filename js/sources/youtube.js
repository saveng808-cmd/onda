// YouTube: búsqueda con su API oficial. El vídeo suena siempre en su propio reproductor.
import { getJson } from '../core/net.js';
import { store } from '../core/store.js';

const API = 'https://www.googleapis.com/youtube/v3';
const ID = /^[\w-]{11}$/;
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
