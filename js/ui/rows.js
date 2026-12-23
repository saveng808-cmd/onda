// Filas de canciones, fichas y el menú de cada canción.
import { h, icon, iconButton, art, clock, toast, sheet, askName, ytLogo, SOURCE_NAME } from './dom.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';

const go = (hash) => { location.hash = hash; };

const sourceTag = (t) => h('span', { class: 'src' }, t.src === 'youtube' ? ytLogo() : '', SOURCE_NAME[t.src]);

/**
 * ctx.list / ctx.index  la lista a la que pertenece, para seguir con la siguiente
 * ctx.grip              muestra el asa para ordenar
 * ctx.extra             opciones propias del menú: [{ icon, label, run }]
 * ctx.plain             no muestra la fuente
 */
export function trackRow(track, ctx = {}) {
  const play = () => {
    if (player.state.track?.id === track.id && player.state.status !== 'error') return player.toggle();
    player.playFrom(track.live ? [track] : ctx.list ?? [track], track.live ? 0 : ctx.index ?? 0);
  };
  return h('li', { class: 'track', 'data-tid': track.id },
    ctx.grip && h('button', { type: 'button', class: 'ico grip', 'aria-label': `Mover ${track.title}. Usa las flechas` }, icon('grip')),
    h('button', { type: 'button', class: 'track-main', onclick: play },
      ctx.number ? h('span', { class: 'num' }, ctx.number) : art(track),
      h('span', { class: 'track-txt' },
        h('span', { class: 't1' }, track.title),
        h('span', { class: 't2' }, track.artist && h('span', { class: 'who' }, track.artist), !ctx.plain && sourceTag(track))),
      track.dur ? h('span', { class: 'len' }, clock(track.dur)) : ''),
    iconButton('more', `Opciones de ${track.title}`, () => trackMenu(track, ctx)));
}

export const trackList = (tracks, ctx = {}) => h('ul', { class: 'tracks' }, tracks.map((t, index) => trackRow(t, { ...ctx, list: tracks, index, number: ctx.numbers ? String(index + 1) : null })));

/** Marca en pantalla la canción que suena. */
export function markPlaying(root = document) {
  const { track, status } = player.state;
  for (const el of root.querySelectorAll('[data-tid]')) {
    const on = el.dataset.tid === track?.id;
    el.classList.toggle('now', on);
    el.classList.toggle('sounding', on && status === 'playing');
  }
}

export function trackMenu(track, ctx = {}) {
  sheet(track.title, (close) => {
    const item = (name, label, run) => h('li', null, h('button', { type: 'button', onclick: () => { close(); run(); } }, icon(name), label));
    const fav = store.isFav(track.id);
    return h('ul', { class: 'menu' },
      !track.live && item('next', 'Reproducir a continuación', () => { player.addNext(track); toast('Sonará a continuación'); }),
      !track.live && item('queue', 'Añadir al final de la cola', () => { player.addLast(track); toast('Añadida a la cola'); }),
      item('heart', fav ? 'Quitar de favoritas' : 'Añadir a favoritas', () => toggleFav(track)),
      !track.live && item('addlist', 'Añadir a una lista', () => pickList(track)),
      (ctx.extra ?? []).map((x) => item(x.icon, x.label, x.run)),
      track.src === 'audius' && track.artistRef && item('person', 'Ver al artista', () => go(`#/artista/${encodeURIComponent(track.artistRef)}`)),
      track.src === 'archive' && track.albumRef && item('disc', 'Ver el disco', () => go(`#/disco/${encodeURIComponent(track.albumRef)}`)),
      track.link && h('li', null, h('a', { href: track.link, target: '_blank', rel: 'noopener', onclick: close }, icon('out'), track.live ? 'Web de la emisora' : `Abrir en ${SOURCE_NAME[track.src]}`)));
  });
}

export function toggleFav(track) {
  toast(store.toggleFav(track) ? 'En favoritas' : 'Quitada de favoritas');
}

export function pickList(track) {
  const add = (list) => toast(store.addToList(list.id, track) ? `Añadida a ${list.name}` : `Ya estaba en ${list.name}`);
  const create = () => askName('Lista nueva', '', (name) => { store.createList(name, [track]); toast(`Añadida a ${name.trim()}`); });
  if (!store.lists.length) return create();
  sheet('Añadir a una lista', (close) => h('ul', { class: 'menu' },
    h('li', null, h('button', { type: 'button', onclick: () => { close(); create(); } }, icon('plus'), 'Lista nueva')),
    store.lists.map((l) => h('li', null, h('button', { type: 'button', onclick: () => { close(); add(l); } }, icon('queue'), h('span', { class: 'grow' }, l.name), h('span', { class: 'dim' }, l.tracks.length))))));
}

/** Ficha cuadrada: discos, artistas, emisoras o canciones. */
export function tile(item, list) {
  const inner = (line1, line2) => [art(item, item.kind === 'artist' ? 'round' : ''), h('span', { class: 't1' }, line1), line2 && h('span', { class: 't2' }, line2)];
  if (item.kind === 'artist') return h('a', { class: 'tile', href: `#/artista/${encodeURIComponent(item.ref)}` }, inner(item.name, 'Artista'));
  if (item.kind === 'archive') return h('a', { class: 'tile', href: `#/disco/${encodeURIComponent(item.ref)}` }, inner(item.title, [item.artist, item.year].filter(Boolean).join(' · ') || item.note));
  if (item.kind === 'audius-album') return h('a', { class: 'tile', href: `#/album/${encodeURIComponent(item.ref)}` }, inner(item.title, `${item.note} · ${item.artist}`));
  const run = () => (player.state.track?.id === item.id && player.state.status !== 'error' ? player.toggle() : player.playFrom(item.live || !list ? [item] : list, item.live || !list ? 0 : list.indexOf(item)));
  return h('button', { type: 'button', class: 'tile', 'data-tid': item.id, onclick: run }, inner(item.title, item.artist));
}

export const strip = (items, cls = '') => h('div', { class: `strip ${cls}` }, items.map((i) => tile(i, items)));
