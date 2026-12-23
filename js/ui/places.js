// Sitios de la app (discos, artistas, listas…) como fichas: para Inicio y Tu biblioteca.
import { h, art, iconButton, paintSaved, toast } from './dom.js';
import { link } from './rows.js';
import { genre as findGenre } from './genres.js';
import { store } from '../core/store.js';

export const LIKED = { title: 'Tus me gusta', cover: { iconName: 'heart', h: 258, cls: 'liked' } };
const FIXED = {
  favoritas: LIKED,
  mp3: { title: 'Mis MP3', cover: { iconName: 'file', h: 28 } },
  emisoras: { title: 'Tus emisoras', cover: { iconName: 'radio', h: 158 } },
  historial: { title: 'Escuchado hace poco', cover: { iconName: 'clock', h: 208 } },
};

/** Todo lo que hace falta para pintar un sitio, o null si ya no existe. */
export function resolve(p) {
  const [name, ...rest] = p.key.split('/');
  const id = rest.join('/');
  if (FIXED[name]) return { key: name, href: `#/${name}`, item: FIXED[name], title: FIXED[name].title, label: 'Lista', artist: '', at: p.at };
  if (name === 'lista') {
    const l = store.list(id);
    return l && { key: p.key, href: link('lista', id), item: { ...(l.tracks[0] ?? {}), title: l.name }, title: l.name, label: 'Lista', artist: '', at: p.at };
  }
  if (name === 'genero') { const g = findGenre(id); return { key: p.key, href: link('genero', id), item: g, title: g.title, label: 'Género', artist: '', at: p.at }; }
  const title = p.title || 'Sin título';
  return { key: p.key, href: link(name, id), item: { ...p, title }, title, label: p.label || (name === 'artista' ? 'Artista' : 'Álbum'), artist: p.artist ?? '', round: name === 'artista', at: p.at };
}

export const placeArt = (r) => art(r.item, r.round ? 'round' : '');

/** Botón para guardar un disco en la biblioteca, o seguir a un artista. */
export function savePlace(place) {
  const artist = place.key.startsWith('artista/');
  const paint = () => {
    const on = store.isSaved(place.key);
    if (artist) { b.textContent = on ? 'Siguiendo' : 'Seguir'; b.setAttribute('aria-pressed', on); } else paintSaved(b, on, on ? ' en tu biblioteca' : ' en tu biblioteca');
  };
  const run = () => { const on = store.toggleSaved(place); paint(); toast(on ? 'En tu biblioteca' : 'Fuera de tu biblioteca'); };
  const b = artist ? h('button', { type: 'button', class: 'btn follow', onclick: run }) : iconButton('addlist', 'Guardar', run, { class: 'save' });
  paint();
  return b;
}
