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

/** { videos, rest }: lo de su canal y lo que falta para tener todo su catálogo. `extra` son sus canciones de otros sitios. */
export function profileTracks(p, extra = []) {
  const videos = isOld(p) ? [] : p.videos.map((v) => youtube.fromSaved(v, p.readAt));
  const chosen = p.songs.filter((s) => s[3]);
  const have = new Set([...videos.map((t) => t.title), ...extra.map((t) => t.title), ...chosen.map((s) => s[0])].flatMap(videoKeys));
  const rest = [...chosen, ...p.songs.filter((s) => !s[3] && !have.has(songKey(s[0])))].map(fromCatalog);
  return { videos, rest };
}

/** Canciones de tus artistas que llevan todas las palabras. */
export function searchProfiles(q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  const seen = new Set();
  return store.profiles.flatMap((p) => {
    const { videos, rest } = profileTracks(p);
    const name = fold(p.name);
    return [...videos, ...rest].filter((t) => { const text = `${fold(t.title)} ${fold(t.artist)} ${name}`; return words.every((w) => text.includes(w)) && !words.every((w) => name.includes(w)); });
  }).filter((t) => !seen.has(t.id) && seen.add(t.id));
}
