// Filas de canciones, fichas y el menú de cada canción.
import { h, icon, iconButton, art, eq, clock, span, toast, sheet, askName, ytLogo, SOURCE_NAME } from './dom.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';
import { finder } from '../sources/finder.js';
import { youtube, videoId } from '../sources/youtube.js';

const go = (hash) => { location.hash = hash; };
export const link = (name, id) => `#/${name}/${encodeURIComponent(id)}`;

const sourceTag = (t) => h('span', { class: 'src' }, t.src === 'youtube' ? ytLogo() : '', SOURCE_NAME[t.src]);

/**
 * ctx.list / ctx.index  la lista a la que pertenece, para seguir con la siguiente
 * ctx.from              { key, name } de dónde sale, para "Suena desde"
 * ctx.grip              muestra el asa para ordenar
 * ctx.extra             opciones propias del menú: [{ icon, label, run }]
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
      art(track),
      h('span', { class: 'track-txt' },
        h('span', { class: 't1' }, track.title),
        h('span', { class: 't2' }, eq(), track.artist && h('span', { class: 'who' }, track.artist),
          ctx.source ? sourceTag(track) : track.dur > 900 ? h('span', { class: 'src' }, span(track.dur)) : ''))),
    iconButton('more', `Opciones de ${track.title}`, () => trackMenu(track, ctx)));
}

export const trackList = (tracks, ctx = {}) => h('ul', { class: 'tracks' }, tracks.map((t, index) => trackRow(t, { ...ctx, list: tracks, index, extra: typeof ctx.extra === 'function' ? ctx.extra(t) : ctx.extra })));

/** Marca en pantalla la canción que suena y los botones de su lista. */
export function markPlaying(root = document) {
  const { track, status } = player.state;
  const busy = status === 'playing' || status === 'loading';
  for (const el of root.querySelectorAll('[data-tid]')) {
    const on = el.dataset.tid === track?.id;
    el.classList.toggle('now', on);
    el.classList.toggle('sounding', on && status === 'playing');
  }
  for (const el of root.querySelectorAll('[data-from]')) {
    const on = busy && el.dataset.from === player.queue.context?.key;
    el.replaceChildren(icon(on ? 'pause' : 'play'));
    el.setAttribute('aria-label', on ? 'Pausa' : 'Reproducir');
  }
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
      item('heart', fav ? 'Quitar de tus favoritas' : 'Guardar en tus favoritas', () => toggleFav(track)),
      !track.live && item('addlist', 'Añadir a una lista', () => pickList(track)),
      !track.live && item('next', 'Poner a continuación', () => { player.addNext(track); toast('Sonará a continuación'); }),
      !track.live && item('queue', 'Añadir a la cola', () => { player.addLast(track); toast('Añadida a la cola'); }),
      (track.want || track.src === 'find') && item('swap', 'Elegir otra versión', () => chooseVersion(track)),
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
    const q = encodeURIComponent([want.artist, want.title].filter(Boolean).join(' '));
    return h('div', { class: 'versions' }, box, paste, h('a', { class: 'link', href: `https://www.youtube.com/results?search_query=${q}`, target: '_blank', rel: 'noopener' }, 'Buscarla en YouTube'));
  }, { sub: want.artist });
}

export function toggleFav(track) {
  toast(store.toggleFav(track) ? 'Guardada en tus favoritas' : 'Quitada de tus favoritas');
}

export function pickList(track) {
  const add = (list) => toast(store.addToList(list.id, track) ? `Añadida a ${list.name}` : `Ya estaba en ${list.name}`);
  const create = () => askName('Lista nueva', '', (name) => { store.createList(name, [track]); toast(`Añadida a ${name.trim()}`); });
  if (!store.lists.length) return create();
  sheet('Añadir a una lista', (close) => h('ul', { class: 'menu' },
    h('li', null, h('button', { type: 'button', onclick: () => { close(); create(); } }, icon('plus'), 'Lista nueva')),
    store.lists.map((l) => h('li', null, h('button', { type: 'button', onclick: () => { close(); add(l); } }, art(l.tracks[0] ?? { title: l.name }), h('span', { class: 'grow' }, l.name), h('span', { class: 'dim' }, l.tracks.length))))));
}

/** Ficha de disco, artista, género, emisora o canción. */
export function card(item, list, from) {
  const inner = (a, line1, line2) => [a, h('span', { class: 't1' }, line1), line2 && h('span', { class: 't2' }, line2)];
  if (item.kind === 'artist') return h('a', { class: 'card round', href: link('artista', item.ref) }, inner(art(item, 'round'), item.name, 'Artista'));
  if (item.kind === 'genre') return h('a', { class: 'card', href: link('genero', item.ref) }, inner(art(item), item.title, 'Lo más escuchado'));
  if (item.kind === 'archive') return h('a', { class: 'card', href: link('disco', item.ref) }, inner(art(item), item.title, item.concert ? item.artist : [item.artist, item.year].filter(Boolean).join(' · ') || item.note));
  if (item.kind === 'audius-album') return h('a', { class: 'card', href: link('album', item.ref) }, inner(art(item), item.title, `${item.note} · ${item.artist}`));
  const alone = item.live || !list;
  const run = () => (player.state.track?.id === item.id && player.state.status !== 'error' ? player.toggle() : player.playFrom(alone ? [item] : list, alone ? 0 : list.indexOf(item), from));
  return h('button', { type: 'button', class: 'card', 'data-tid': item.id, onclick: run }, inner(art(item), item.title, item.artist));
}

export const shelf = (items, cls = '', from) => h('div', { class: cls === 'grid' ? 'grid' : `shelf ${cls}` }, items.map((i) => card(i, items, from)));
