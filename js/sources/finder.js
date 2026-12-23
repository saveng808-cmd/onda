// Canciones importadas de las que solo se sabe el nombre. Se buscan al ponerlas:
// primero en tus MP3, luego en Audius y, si no están, en YouTube.
import { sameSong, bareTitle } from '../core/lists.js';
import { audius } from './audius.js';
import { local } from './local.js';
import { youtube } from './youtube.js';

/** Convierte { title, artist, album, dur } en una canción por encontrar. */
export const toFind = (s) => {
  const ref = `${s.artist}|${s.title}`.toLowerCase().slice(0, 300);
  return { id: `find:${ref}`, src: 'find', ref, title: s.title, artist: s.artist, album: s.album, dur: s.dur };
};

export const queryOf = (t) => [t.artist.split(/[,;]/)[0], t.title].filter(Boolean).join(' ');

/** La canción encontrada recuerda qué se pedía, para poder cambiar de versión. */
const asked = (want) => ({ title: want.title, artist: want.artist, dur: want.dur });
const found = (want, got) => ({ ...got, want: asked(want) });

export const finder = {
  /** Solo donde no hay anuncios y suena con la pantalla apagada. */
  async free(want) {
    const mine = (await local.all().catch(() => [])).find((t) => sameSong(want, t));
    if (mine) return found(want, mine);
    if (!want.artist) return null;
    const list = await audius.search(`${want.artist.split(/[,;]/)[0]} ${bareTitle(want.title)}`, 10);
    // Hay cuentas que se hacen pasar por artistas conocidos: solo valen las verificadas.
    const hit = list.find((t) => t.verified && sameSong(want, t));
    return hit ? found(want, hit) : null;
  },

  /** `video: false` cuando la pantalla está apagada: YouTube no podría sonar. */
  async find(want, { video = true } = {}) {
    const hit = await this.free(want).catch(() => null);
    if (hit || !video) return hit;
    if (!youtube.ready) {
      const e = new Error(`«${want.title}» no está en las fuentes libres. Para oírla en YouTube, pon tu clave en Ajustes.`);
      e.needsKey = true;
      throw e;
    }
    const [first] = await youtube.search(queryOf(want), 5);
    return first ? found(want, first) : null;
  },

  /** Todas las versiones que hay, para elegir a mano. */
  async versions(want) {
    const q = queryOf(want);
    const [mine, open, videos] = await Promise.all([
      local.search(want.title).catch(() => []),
      audius.search(q, 8).catch(() => []),
      youtube.ready ? youtube.search(q, 10).catch(() => []) : [],
    ]);
    return [...mine, ...open, ...videos].map((t) => found(want, t));
  },
};
