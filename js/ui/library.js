// Tu biblioteca y el panel de crear.
import { h, icon, iconButton, askName, sheet, logo } from './dom.js';
import { link, markPlaying } from './rows.js';
import { resolve, placeArt } from './places.js';
import { newProfile } from './profile.js';
import { store } from '../core/store.js';

const CHIPS = [['listas', 'Listas'], ['albumes', 'Álbumes'], ['artistas', 'Artistas']];
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const songs = (n) => `${n.toLocaleString('es')} ${n === 1 ? 'canción' : 'canciones'}`;
/** Las listas llevan en su identificador el momento en que se crearon. */
const bornAt = (id) => { const t = parseInt(id.slice(0, -6), 36); return t > 1.6e12 && t < 4e12 ? t : 0; };

export const newList = () => askName('Ponle nombre a tu lista', '', (n) => { location.hash = link('lista', store.createList(n).id); });

export function createSheet() {
  sheet('Crear', (close) => {
    const option = (name, title, text, props) => h('li', null, h(props.href ? 'a' : 'button', { ...(props.href ? {} : { type: 'button' }), ...props },
      h('span', { class: 'bubble' }, icon(name)), h('span', { class: 'grow' }, h('span', { class: 't1' }, title), h('span', { class: 't2' }, text))));
    return h('ul', { class: 'menu create' },
      option('file', 'Lista', 'Crea una lista con las canciones que quieras', { onclick: () => { close(); newList(); } }),
      option('person', 'Artista', 'Junta su YouTube, su Spotify, su SoundCloud…', { onclick: () => { close(); newProfile(); } }),
      option('import', 'Importar listas', 'Trae las tuyas o las de tus amigos', { href: '#/importar', onclick: close }),
      option('plus', 'Tus MP3', 'Añade la música que tengas en el móvil', { href: '#/mp3', onclick: close }));
  });
}

/** Todo lo de la biblioteca, sin ordenar. */
function entries() {
  const last = new Map(store.recents.map((p) => [p.key, p.at]));
  const live = store.favs.filter((t) => t.live).length;
  const add = (key, group, sub, at = 0) => { const r = resolve({ key, at }); return r && { ...r, group, sub, at: Math.max(at, last.get(key) ?? 0) }; };
  return [
    { ...add('favoritas', 'listas', `Lista • ${songs(store.favs.length - live)}`), pinned: true },
    live && add('emisoras', 'listas', `Lista • ${live} ${live === 1 ? 'emisora' : 'emisoras'}`),
    ...store.lists.map((l) => add(`lista/${l.id}`, 'listas', `Lista • ${songs(l.tracks.length)}`, bornAt(l.id))),
    ...store.profiles.map((p) => add(`perfil/${p.id}`, 'artistas', 'Artista', p.at)),
    ...store.saved.map((p) => {
      const r = resolve(p);
      return { ...r, group: r.round ? 'artistas' : r.label === 'Lista' ? 'listas' : 'albumes', sub: r.round ? 'Artista' : [r.label, r.artist].filter(Boolean).join(' • '), at: Math.max(p.at, last.get(p.key) ?? 0) };
    }),
    add('mp3', 'listas', 'Lista • En tu móvil'),
    store.history.length && add('historial', 'listas', `Lista • ${songs(store.history.length)}`),
  ].filter(Boolean);
}

const EMPTY = {
  listas: ['Crea tu primera lista', 'Toca Crear, abajo a la derecha.'],
  albumes: ['Aún no hay álbumes', 'Abre un disco y toca + para guardarlo aquí.'],
  artistas: ['Aún no sigues a nadie', 'Abre un artista y toca Seguir.'],
};

export function library() {
  let group = '';
  const body = h('ul');
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Mostrar' }, CHIPS.map(([id, label]) => h('button', { type: 'button', 'aria-pressed': false, 'data-f': id, onclick: () => { group = group === id ? '' : id; paint(); } }, label)));
  const input = h('input', { type: 'search', placeholder: 'Buscar en tu biblioteca', 'aria-label': 'Buscar en tu biblioteca', autocomplete: 'off', oninput: () => paint() });
  const finder = h('div', { class: 'searchbox slim', hidden: true }, icon('search'), input);
  const order = h('button', { type: 'button', class: 'order', onclick: () => store.set('libSort', store.settings.libSort === 'nombre' ? 'recientes' : 'nombre') });
  const view = iconButton('tiles', 'Ver en cuadrícula', () => store.set('libGrid', !store.settings.libGrid));

  function paint() {
    const { libSort, libGrid } = store.settings;
    const word = fold(input.value.trim());
    for (const c of chips.children) c.setAttribute('aria-pressed', c.dataset.f === group);
    order.replaceChildren(icon('order'), libSort === 'nombre' ? 'Alfabético' : 'Recientes');
    view.replaceChildren(icon(libGrid ? 'rows' : 'tiles'));
    view.setAttribute('aria-label', libGrid ? 'Ver en filas' : 'Ver en cuadrícula');
    const list = entries().filter((e) => (!group || e.group === group) && (!word || fold(`${e.title} ${e.artist}`).includes(word)))
      .sort((a, b) => !!b.pinned - !!a.pinned || (libSort === 'nombre' ? a.title.localeCompare(b.title, 'es') : b.at - a.at));
    body.className = libGrid ? 'lib-grid' : 'lib';
    body.replaceChildren(...list.map((e) => h('li', { class: 'track', 'data-ctx': e.key }, h('a', { class: 'track-main', href: e.href }, placeArt(e),
      h('span', { class: 'track-txt' }, h('span', { class: 't1' }, e.title), h('span', { class: 't2' }, e.pinned ? icon('pin') : '', h('span', { class: 'who' }, e.sub)))))));
    const none = word ? ['Sin resultados', `Nada en tu biblioteca con «${input.value.trim()}».`] : group && EMPTY[group];
    if (none && !list.some((e) => word || e.group !== 'listas' || e.key.startsWith('lista/') || e.pinned)) body.append(h('li', { class: 'empty' }, h('b', null, none[0]), none[1]));
    markPlaying(body);
  }

  const el = h('div', { class: 'view library' },
    h('header', { class: 'top' }, h('a', { href: '#/ajustes', 'aria-label': 'Ajustes' }, logo()), h('h1', { class: 'grow' }, 'Tu biblioteca'),
      iconButton('search', 'Buscar en tu biblioteca', () => { finder.hidden = !finder.hidden; if (finder.hidden) { input.value = ''; paint(); } else input.focus(); }),
      iconButton('plus', 'Crear', createSheet)),
    chips, finder, h('div', { class: 'lib-bar' }, order, view), body);
  paint();
  el.onhide = store.on('change', paint);
  return el;
}
