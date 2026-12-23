// YouTube: búsqueda con su API oficial. El vídeo suena siempre en su propio reproductor.
import { getJson } from '../core/net.js';
import { store } from '../core/store.js';
import { account } from '../core/account.js';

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

/** Pregunta a la API con la cuenta de Google o, si no la hay, con la clave de Ajustes. */
async function ask(path, params, opts = {}) {
  if (!account.on) return getJson(`${API}/${path}?${new URLSearchParams({ ...params, key: store.settings.ytKey })}`, opts);
  const url = `${API}/${path}?${new URLSearchParams(params)}`;
  const as = async (renew) => getJson(url, { ...opts, headers: { Authorization: `Bearer ${await account.token(renew)}` } });
  try { return await as(false); } catch (e) { if (e.status === 401) return as(true); throw e; }
}

function explain(err) {
  if (!err.status && err.message && err.name === 'Error') return err; // ya viene explicado: es de la cuenta
  const reason = err.body?.error?.errors?.[0]?.reason ?? '';
  const text = err.body?.error?.message ?? '';
  if (reason === 'accessNotConfigured') return new Error('Falta activar «YouTube Data API v3» en el proyecto de Google.');
  if (/quota|rateLimit/i.test(reason)) return new Error('Has gastado las búsquedas de YouTube de hoy. Se renuevan mañana.');
  if (/API key not valid/i.test(text) || reason === 'keyInvalid') return new Error('YouTube no acepta la clave. Revísala en Ajustes.');
  if (err.status === 403 && !account.on) return new Error('La clave no tiene permiso para YouTube desde esta dirección. Revisa sus restricciones en Google Cloud.');
  return new Error('YouTube no responde ahora mismo.');
}

export const youtube = {
  get ready() { return account.on || !!store.settings.ytKey; },

  async search(q, limit = 15) {
    try {
      const data = await ask('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: limit, q });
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
      if (e.status) throw Object.assign(new Error('Ese vídeo es privado, no existe o no deja verse fuera de YouTube.'), { gone: e.status < 500 && e.status !== 429 });
      throw new Error('YouTube no responde ahora mismo.');
    }
  },

  /** Lista entera con la clave: sin límite de vídeos y con su nombre. */
  async playlist(id, name) {
    try {
      const info = name ? {} : await ask('playlists', { part: 'snippet', id }, { fresh: true });
      const tracks = [];
      let pageToken = '';
      do {
        const data = await ask('playlistItems', { part: 'snippet', playlistId: id, maxResults: 50, ...(pageToken && { pageToken }) }, { fresh: true });
        for (const { snippet: s } of data.items ?? []) {
          // Los vídeos borrados o privados vienen sin dueño.
          if (ID.test(s.resourceId?.videoId ?? '') && s.videoOwnerChannelTitle) tracks.push(toTrack(s.resourceId.videoId, { title: s.title, channelTitle: s.videoOwnerChannelTitle.replace(/ - Topic$/, '') }));
        }
        pageToken = data.nextPageToken ?? '';
      } while (pageToken && tracks.length < 2000);
      return { name: name || plain(info.items?.[0]?.snippet?.title) || 'Lista de YouTube', tracks };
    } catch (e) {
      if (e.status === 404) throw new Error(PRIVATE);
      throw explain(e);
    }
  },

  /** Las listas de tu cuenta, también las privadas, y los vídeos que te gustan. */
  async mine() {
    try {
      const out = [{ id: 'LL', name: 'Vídeos que me gustan', count: null }];
      let pageToken = '';
      do {
        const data = await ask('playlists', { part: 'snippet,contentDetails', mine: 'true', maxResults: 50, ...(pageToken && { pageToken }) }, { fresh: true });
        for (const p of data.items ?? []) if (p.contentDetails?.itemCount) out.push({ id: p.id, name: plain(p.snippet.title), count: p.contentDetails.itemCount });
        pageToken = data.nextPageToken ?? '';
      } while (pageToken && out.length < 500);
      return out;
    } catch (e) { throw explain(e); }
  },

  /** Nombre de una lista sin clave. Falla si es privada. */
  async playlistName(id) {
    try {
      const d = await getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/playlist?list=${id}`)}`);
      return d.title || 'Lista de YouTube';
    } catch (e) { throw new Error(e.status ? PRIVATE : 'YouTube no responde ahora mismo.'); }
  },

  /** Lista con los vídeos de un canal: primero los más vistos y, si no la hay, todos. */
  channelLists: (channel) => [`UULP${channel.slice(2)}`, `UU${channel.slice(2)}`],
  fromSaved: ([id, title, channel], at) => ({ ...toTrack(id, { title: '', channelTitle: '' }), title, artist: channel, ytAt: at }),

  /** Títulos de una tanda de vídeos sin clave. `step(hechos, sinRespuesta)` va avisando. `song` dice si es la canción del disco y no un vídeo. */
  async titles(ids, step) {
    const out = new Array(ids.length);
    let next = 0;
    let done = 0;
    let mute = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < ids.length) {
        const i = next++;
        out[i] = await this.fromLink(ids[i]).catch((e) => { if (!e.gone) mute++; return null; }); // privado, borrado o que no deja verse fuera
        step(++done, mute);
      }
    }));
    return out.filter(Boolean).map((t) => ({ ...t, artist: t.artist.replace(/ - Topic$/, ''), song: / - Topic$/.test(t.artist) }));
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
      const data = await ask('videos', { part: 'snippet', id: ids.slice(i, i + 50).join(',') });
      for (const v of data.items ?? []) patches.set(`youtube:${v.id}`, toTrack(v.id, v.snippet));
    }
    if (patches.size) store.patchTracks(patches);
  },
};
