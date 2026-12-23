// Filas de canciones, fichas y el menú de cada canción.
import { h, icon, iconButton, art, eq, clock, span, toast, sheet, askName, ytLogo, paintSaved, SOURCE_NAME } from './dom.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';
import { finder } from '../sources/finder.js';
import { searchOutside, awaySheet } from './connect.js';
import { youtube, videoId } from '../sources/youtube.js';
import { LIKED } from './places.js';

const songCount = (n) => `${n.toLocaleString('es')} ${n === 1 ? 'canción' : 'canciones'}`;

const go = (hash) => { location.hash = hash; };
export const link = (name, id) => `#/${name}/${encodeURIComponent(id)}`;

const sourceTag = (t) => h('span', { class: 'src' }, t.src === 'youtube' ? ytLogo() : '', SOURCE_NAME[t.src]);

/**
 * ctx.list / ctx.index  la lista a la que pertenece, para seguir con la siguiente
 * ctx.from              { key, name } de dónde sale, para "Suena desde"
 * ctx.grip              muestra el asa para ordenar
 * ctx.extra             opciones propias del menú: [{ icon, label, run }]
 * ctx.all / ctx.start   si es un trozo de otra lista: cuál y desde dónde
 * ctx.bare              sin carátula: en un disco sería siempre la misma
 * ctx.source            dice de qué fuente es (en listas mezcladas)
 */
export function trackRow(track, ctx = {}) {
  const play = () => {
    if (player.state.track?.id === track.id && player.state.status !== 'error') return player.toggle();
    player.playFrom(track.live ? [track] : ctx.list ?? [track], track.live ? 0 : ctx.index ?? 0, ctx.from);
  };
  return h('li', { class: 'track', 'data-tid': track.id },
    ctx.grip && h('button', { type: 'button', class: 'ico grip', 'aria-label': `Mover ${track.title}. Usa las flechas` }, icon('grip')),
    h('button', { type: 'button', class: 'track-main', onclick: play },
      ctx.bare ? '' : art(track),
      h('span', { class: 'track-txt' },
        h('span', { class: 't1' }, track.title),
        h('span', { class: 't2' }, eq(), track.artist && h('span', { class: 'who' }, track.artist),
          ctx.source ? sourceTag(track) : track.dur > 900 ? h('span', { class: 'src' }, span(track.dur)) : ''))),
    h('button', { type: 'button', class: 'ico saved', hidden: true, 'aria-label': `${track.title} está guardada. Cambiar`, onclick: () => saveTrack(track) }, icon('check')),
    iconButton('more', `Opciones de ${track.title}`, () => trackMenu(track, ctx)));
}

export const trackList = (tracks, ctx = {}) => h('ul', { class: 'tracks' }, tracks.map((t, i) => trackRow(t, { ...ctx, list: ctx.all ?? tracks, index: (ctx.start ?? 0) + i, extra: typeof ctx.extra === 'function' ? ctx.extra(t) : ctx.extra })));

/** Marca en pantalla la canción que suena y los botones de su lista. */
export function markPlaying(root = document) {
  const { track, status } = player.state;
  const busy = status === 'playing' || status === 'loading';
  for (const el of root.querySelectorAll('[data-tid]')) {
    const on = el.dataset.tid === track?.id;
    el.classList.toggle('now', on);
    el.classList.toggle('sounding', on && status === 'playing');
  }
  const place = player.queue.context?.key;
  for (const el of root.querySelectorAll('[data-ctx]')) {
    el.classList.toggle('now', !!track && el.dataset.ctx === place);
    el.classList.toggle('sounding', el.dataset.ctx === place && status === 'playing');
  }
  markSaved(root);
  for (const el of root.querySelectorAll('[data-from]')) {
    const on = busy && el.dataset.from === player.queue.context?.key;
    el.replaceChildren(icon(on ? 'pause' : 'play'));
    el.setAttribute('aria-label', on ? 'Pausa' : 'Reproducir');
  }
}

/** Enseña la marca verde en las canciones guardadas. */
export function markSaved(root = document) {
  const favs = new Set(store.favs.map((t) => t.id));
  for (const el of root.querySelectorAll('.track[data-tid] > .saved')) el.hidden = !favs.has(el.parentElement.dataset.tid);
}

/** Botón redondo que reproduce una lista entera, o la pausa si ya suena. */
export const playButton = (tracks, from) => h('button', {
  type: 'button', class: 'play', 'data-from': from.key, 'aria-label': 'Reproducir', disabled: !tracks.length,
  onclick: () => (player.queue.context?.key === from.key && player.state.status !== 'error' ? player.toggle() : player.playFrom(tracks, 0, from)),
}, icon('play'));

export function trackMenu(track, ctx = {}) {
  sheet(track.title, (close) => {
    const item = (name, label, run) => h('li', null, h('button', { type: 'button', onclick: () => { close(); run(); } }, icon(name), label));
    const fav = store.isFav(track.id);
    return h('ul', { class: 'menu' },
      item(fav ? 'check' : 'addlist', fav ? 'Quitar de Tus me gusta' : 'Añadir a Tus me gusta', () => toggleFav(track)),
      !track.live && item('plus', 'Añadir a una lista', () => pickList(track)),
      !track.live && item('next', 'Poner a continuación', () => { player.addNext(track); toast('Sonará a continuación'); }),
      !track.live && item('queue', 'Añadir a la cola', () => { player.addLast(track); toast('Añadida a la cola'); }),
      (track.want || track.src === 'find') && item('swap', 'Elegir otra versión', () => chooseVersion(track)),
      track.src === 'youtube' && item('moon', 'Oírla con la pantalla apagada', () => awaySheet(track)),
      (ctx.extra ?? []).map((x) => item(x.icon, x.label, x.run)),
      track.src === 'audius' && track.artistRef && item('person', 'Ir al artista', () => go(link('artista', track.artistRef))),
      track.src === 'archive' && track.albumRef && item('disc', track.concert ? 'Ir al concierto' : 'Ir al disco', () => go(link('disco', track.albumRef))),
      track.link && h('li', null, h('a', { href: track.link, target: '_blank', rel: 'noopener', onclick: close }, icon('out'), track.live ? 'Web de la emisora' : `Abrir en ${SOURCE_NAME[track.src]}`)));
  }, { item: track, sub: [track.artist, track.dur ? clock(track.dur) : ''].filter(Boolean).join(' · ') });
}

/** Canciones importadas: si la encontrada no es la buena, se elige otra o se pega un enlace. */
function chooseVersion(track) {
  const want = track.want ?? track;
  sheet(want.title, (close) => {
    const use = (t) => { close(); player.replace(track.id, { ...t, want: { title: want.title, artist: want.artist, dur: want.dur } }); toast('Versión cambiada'); };
    const box = h('div', { class: 'wait', role: 'status', 'aria-label': 'Buscando' }, h('i'), h('i'), h('i'));
    finder.versions(want).then((all) => {
      box.className = '';
      box.replaceChildren(all.length
        ? h('ul', { class: 'tracks' }, all.map((t) => h('li', { class: 'track' }, h('button', { type: 'button', class: 'track-main', onclick: () => use(t) }, art(t), h('span', { class: 'track-txt' }, h('span', { class: 't1' }, t.title), h('span', { class: 't2' }, h('span', { class: 'who' }, t.artist), sourceTag(t)))))))
        : h('p', { class: 'note' }, 'No aparece en ninguna fuente libre.'));
    });
    const input = h('input', { type: 'url', placeholder: 'Pega un enlace de YouTube', 'aria-label': 'Enlace de YouTube', autocomplete: 'off' });
    const paste = h('form', { class: 'inline', onsubmit: async (e) => {
      e.preventDefault();
      const id = videoId(input.value);
      if (!id) return toast('Ese no es un enlace de un vídeo de YouTube.');
      try { use(await youtube.fromLink(id)); } catch (err) { toast(err.message); }
    } }, input, h('button', { class: 'btn' }, 'Usar'));
    return h('div', { class: 'versions' }, box, paste, h('div', { class: 'btns' }, searchOutside(track)), h('p', { class: 'note' }, 'También puedes compartir el vídeo con Onda desde YouTube.'));
  }, { sub: want.artist });
}

export function toggleFav(track) {
  toast(store.toggleFav(track) ? 'Añadida a Tus me gusta' : 'Quitada de Tus me gusta');
}

/** El botón +: la primera vez guarda; después deja elegir en qué listas está. */
export function saveTrack(track) {
  if (track.live) return toast(store.toggleFav(track) ? 'Emisora guardada' : 'Emisora quitada');
  if (store.isFav(track.id)) return pickList(track);
  store.toggleFav(track);
  toast('Añadida a Tus me gusta', { label: 'Cambiar', run: () => pickList(track) });
}


/** Ficha de disco, artista, género, emisora o canción. */
export function card(item, list, from) {
  const inner = (a, line1, line2) => [a, h('span', { class: 't1' }, line1), line2 && h('span', { class: 't2' }, line2)];
  if (item.kind === 'artist') return h('a', { class: 'card round', href: link('artista', item.ref) }, inner(art(item, 'round'), item.name, 'Artista'));
  if (item.kind === 'perfil') return h('a', { class: 'card round', href: link('perfil', item.ref) }, inner(art(item, 'round'), item.name, 'Tu perfil'));
  if (item.kind === 'genre') return h('a', { class: 'card', href: link('genero', item.ref) }, inner(art(item), item.title, 'Lo más escuchado'));
  if (item.kind === 'archive') return h('a', { class: 'card', href: link('disco', item.ref) }, inner(art(item), item.title, item.concert ? item.artist : [item.artist, item.year].filter(Boolean).join(' · ') || item.note));
  if (item.kind === 'audius-album') return h('a', { class: 'card', href: link('album', item.ref) }, inner(art(item), item.title, `${item.note} · ${item.artist}`));
  const alone = item.live || !list;
  const run = () => (player.state.track?.id === item.id && player.state.status !== 'error' ? player.toggle() : player.playFrom(alone ? [item] : list, alone ? 0 : list.indexOf(item), from));
  return h('button', { type: 'button', class: 'card', 'data-tid': item.id, onclick: run }, inner(art(item), item.title, item.artist));
}

export const shelf = (items, cls = '', from) => h('div', { class: cls === 'grid' ? 'grid' : `shelf ${cls}` }, items.map((i) => card(i, items, from)));

export function pickList(track) {
  const create = () => askName('Lista nueva', '', (name) => { store.createList(name, [track]); toast(`Añadida a ${name.trim()}`); });
  sheet('Añadir a una lista', (close) => {
    // Cada fila es una casilla: se puede poner y quitar de varias sin cerrar.
    const box = (item, name, has, change, count) => {
      const mark = h('span', { class: 'mark' });
      const paint = () => { const on = has(); mark.replaceChildren(icon(on ? 'check' : 'circle')); mark.classList.toggle('on', on); b.setAttribute('aria-pressed', on); n.textContent = songCount(count()); };
      const n = h('span', { class: 't2' });
      const b = h('button', { type: 'button', onclick: () => { change(); paint(); } }, art(item), h('span', { class: 'grow' }, h('span', { class: 't1' }, name), n), mark);
      paint();
      return h('li', null, b);
    };
    return h('div', null,
      h('ul', { class: 'menu picks' },
        h('li', null, h('button', { type: 'button', onclick: () => { close(); create(); } }, h('span', { class: 'bubble' }, icon('plus')), 'Lista nueva')),
        box(LIKED, LIKED.title, () => store.isFav(track.id), () => store.toggleFav(track), () => store.favs.filter((t) => !t.live).length),
        store.lists.map((l) => box({ ...(l.tracks[0] ?? {}), title: l.name }, l.name, () => l.tracks.some((t) => t.id === track.id), () => (store.addToList(l.id, track) || store.removeFromList(l.id, track.id)), () => l.tracks.length))),
      h('div', { class: 'btns center' }, h('button', { type: 'button', class: 'btn solid', onclick: close }, 'Listo')));
  }, { item: track, sub: track.title });
}
