// La música de los perfiles de artistas que se han creado.
import { store } from '../core/store.js';
import { fold, songKey, videoKeys } from './artists.js';
import { toFind } from './finder.js';
import { youtube } from './youtube.js';

const MONTH = 30 * 24 * 3600 * 1000;
/** YouTube no deja guardar sus datos más de un mes sin volver a leerlos. */
export const isOld = (p) => Date.now() - p.readAt > MONTH;

/** Una canción del catálogo: con el vídeo que se eligió o, si aún no lo tiene, por encontrar. */
function fromCatalog([title, artist, dur, video]) {
  const want = { title, artist, dur };
  return video ? { ...youtube.fromSaved([video, title, artist], Date.now()), want } : toFind({ ...want, album: '' });
}

/**
 * { songs, videos, clips, rest }: sus canciones, lo que solo está en vídeo, los videoclips de esas canciones
 * y lo que falta para tener todo su catálogo. `extra` son sus canciones de otros sitios.
 */
export function profileTracks(p, extra = []) {
  const all = isOld(p) ? [] : p.videos;
  const twice = new Set();
  // La misma canción sale en el single y en el disco: con una basta.
  const sung = all.filter(([, title, artist, song]) => { const key = fold(`${artist}|${title}`); return song && !twice.has(key) && twice.add(key); });
  const tight = (key) => key.replaceAll(' ', ''); // «BRO x3» y «BROx3» son la misma
  const keys = new Set(sung.map((v) => tight(songKey(v[1]))).filter((k) => k && k !== tight(songKey(p.name))));
  const isClip = (v) => videoKeys(v[1]).some((k) => keys.has(tight(k)));
  const seen = all.filter((v) => !v[3]);
  const [songs, videos, clips] = [sung, seen.filter((v) => !isClip(v)), seen.filter(isClip)].map((list) => list.map((v) => youtube.fromSaved(v, p.readAt)));
  const chosen = p.songs.filter((s) => s[3]);
  const have = new Set([...all.map((v) => v[1]), ...extra.map((t) => t.title), ...chosen.map((s) => s[0])].flatMap(videoKeys));
  const rest = [...chosen, ...p.songs.filter((s) => !s[3] && !have.has(songKey(s[0])))].map(fromCatalog);
  return { songs, videos, clips, rest };
}

/** Canciones de tus artistas que llevan todas las palabras. */
export function searchProfiles(q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  const seen = new Set();
  return store.profiles.flatMap((p) => {
    const { songs, videos, clips, rest } = profileTracks(p);
    const name = fold(p.name);
    return [...songs, ...videos, ...clips, ...rest].filter((t) => { const text = `${fold(t.title)} ${fold(t.artist)} ${name}`; return words.every((w) => text.includes(w)) && !words.every((w) => name.includes(w)); });
  }).filter((t) => !seen.has(t.id) && seen.add(t.id));
}
