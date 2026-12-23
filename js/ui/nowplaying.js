// Mini reproductor, reproductor a pantalla completa y cola.
import { h, icon, iconButton, art, clock, toast, sheet, sortable, swipe, ytLogo, paintSaved, share, SOURCE_NAME } from './dom.js';
import { saveTrack, trackMenu, trackRow, markPlaying, markSaved, link } from './rows.js';
import { tintOf, ownTint } from './color.js';
import { lockedSheet, awaySheet } from './connect.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';

const root = document.getElementById('player');
const mini = document.getElementById('mini');
const s = player.state;
let open = false;
let scrubbing = null;
let queueSheet = null;

// ---------- Barra de tiempo ----------
const hit = h('div', { class: 'seek-hit', role: 'slider', tabindex: '0', 'aria-label': 'Posición', 'aria-valuemin': '0' }, h('i'));
const left = h('span');
const right = h('span');
const seek = h('div', { class: 'seek' }, hit, h('div', { class: 'times' }, left, right));
const at = (e) => { const b = hit.getBoundingClientRect(); return Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1) * s.dur; };
hit.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (s.track?.live || !s.dur) return;
  hit.setPointerCapture(e.pointerId);
  scrubbing = at(e);
  seek.classList.add('drag');
  paintTime();
});
hit.addEventListener('pointermove', (e) => { if (scrubbing != null) { scrubbing = at(e); paintTime(); } });
hit.addEventListener('pointerup', () => { if (scrubbing != null) { const to = scrubbing; endScrub(); player.seek(to); } });
hit.addEventListener('pointercancel', endScrub);
hit.addEventListener('keydown', (e) => {
  const jump = { ArrowLeft: -5, ArrowRight: 5, PageDown: -30, PageUp: 30 }[e.key];
  if (!jump) return;
  e.preventDefault();
  player.seek(s.time + jump);
});
function endScrub() { scrubbing = null; seek.classList.remove('drag'); paintTime(); }

function paintTime() {
  const live = !!s.track?.live;
  const dur = live ? 0 : Math.round(s.dur);
  const now = scrubbing ?? s.time;
  seek.classList.toggle('live', live);
  hit.style.setProperty('--p', dur ? Math.min(now / dur, 1) : 0);
  left.textContent = live ? 'En directo' : clock(now);
  right.textContent = live ? '' : clock(dur);
  hit.setAttribute('aria-valuemax', dur);
  hit.setAttribute('aria-valuenow', Math.round(now));
  hit.setAttribute('aria-valuetext', live ? 'En directo' : `${clock(now)} de ${clock(dur)}`);
}

// ---------- Pantalla completa ----------
const cover = h('div', { class: 'cover' });
const stage = h('div', { class: 'stage' }, cover);
// Va suelto, encima de todo: si se moviera en el documento, YouTube empezaría de cero.
const video = h('div', { class: 'video', hidden: true }, h('div', { id: 'yt-host' }));
const from = h('div', { class: 'from grow' });
const title = h('h2', { class: 'np-title' });
const artist = h('p', { class: 'np-artist' });
const source = h('span');
const favBtn = iconButton('addlist', 'Guardar', () => s.track && saveTrack(s.track), { class: 'save' });
const playBtn = h('button', { type: 'button', class: 'play', onclick: () => player.toggle() });
const shuffleBtn = iconButton('shuffle', 'Aleatorio', () => { toast(player.toggleShuffle() ? 'Orden aleatorio' : 'En orden'); });
const repeatBtn = iconButton('repeat', 'Repetir', () => { toast({ off: 'Sin repetir', all: 'Se repite la cola', one: 'Se repite esta canción' }[player.cycleRepeat()]); });
const shareBtn = iconButton('share', 'Compartir', () => s.track?.link && share(s.track.title, s.track.link));
const head = h('header', null, iconButton('down', 'Cerrar el reproductor', () => history.back()), from, iconButton('more', 'Más opciones', () => s.track && trackMenu(s.track)));

root.append(head, stage,
  h('div', { class: 'np-info' }, h('div', { class: 'grow' }, title, artist), favBtn),
  seek,
  h('div', { class: 'deck' }, shuffleBtn, iconButton('prev', 'Anterior', () => player.prev(), { class: 'skip' }), playBtn, iconButton('next', 'Siguiente', () => player.next(), { class: 'skip' }), repeatBtn),
  h('div', { class: 'foot' }, source, h('span', { class: 'grow' }), shareBtn, iconButton('queue', 'Cola', openQueue)));

root.after(video);

const down = () => history.back();
swipe(stage, { left: () => player.next(), right: () => player.prev(), down }, { follow: cover });
swipe(head, { down });

export function openPlayer(e, fromHistory = false) {
  if (open || !s.track) return;
  open = true;
  root.inert = false;
  root.classList.add('on');
  document.body.classList.add('locked');
  if (!fromHistory) history.pushState({ player: true }, '');
  root.querySelector('button').focus({ preventScroll: true, focusVisible: false });
  placeVideo();
  paintTime();
}

function closePlayer() {
  if (!open) return;
  open = false;
  root.classList.remove('on');
  root.inert = true;
  document.body.classList.remove('locked');
  mini.querySelector('button')?.focus({ preventScroll: true, focusVisible: false });
  folded = !busy();
  placeVideo();
}

// ---------- Dónde se ve el vídeo ----------
// YouTube solo puede sonar con su vídeo a la vista, de 200 × 200 como poco y sin nada encima:
// o en el reproductor grande, o en pequeño sobre la barra de abajo. Plegado, siempre en pausa.
let folded = true;
const busy = () => s.status === 'playing' || s.status === 'loading';

function placeVideo() {
  const isYt = s.track?.src === 'youtube';
  if (!isYt) folded = true;
  else if (busy()) folded = false;
  const was = video.getBoundingClientRect();
  const { classList } = document.body;
  classList.toggle('yt-on', isYt);
  classList.toggle('yt-full', isYt && open);
  classList.toggle('yt-dock', isYt && !open && !folded);
  video.hidden = !isYt || (!open && folded);
  const now = video.getBoundingClientRect();
  if (!was.width || !now.width || (was.top === now.top && was.width === now.width) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const moved = `translate(${was.left - now.left}px, ${was.top - now.top}px) scale(${was.width / now.width}, ${was.height / now.height})`;
  video.animate([{ transform: moved }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}

function fold() {
  player.pause();
  folded = true;
  placeVideo();
}
addEventListener('popstate', () => {
  if (open && !history.state?.player) closePlayer();
  else if (!open && history.state?.player) openPlayer(null, true);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !document.querySelector('dialog[open]')) history.back(); });

// ---------- Mini reproductor ----------
const miniArt = h('span');
const miniT1 = h('span', { class: 't1' });
const miniT2 = h('span', { class: 't2' });
const miniMain = h('button', { type: 'button', class: 'mini-main', 'aria-label': 'Abrir el reproductor', onclick: openPlayer }, miniArt, h('span', { class: 'track-txt' }, miniT1, miniT2));
const miniFav = iconButton('addlist', 'Guardar', () => s.track && saveTrack(s.track), { class: 'save' });
const miniPlay = h('button', { type: 'button', class: 'ico toggle', onclick: () => player.toggle() });
mini.append(miniMain, miniFav, miniPlay,
  iconButton('next', 'Siguiente', () => player.next(), { class: 'dock-only skip' }),
  iconButton('close', 'Parar y cerrar el vídeo', fold, { class: 'dock-only shut' }),
  h('i', { class: 'mini-bar' }));
swipe(miniMain, { left: () => player.next(), right: () => player.prev() });

// ---------- Cola ----------
function openQueue() {
  queueSheet = sheet('Cola', () => h('div', { class: 'queue' }));
  queueSheet.addEventListener('close', () => { queueSheet = null; });
  paintQueue();
}

function paintQueue() {
  if (!queueSheet) return;
  const { current, upcoming } = player.queue;
  const list = h('ul', { class: 'tracks' }, upcoming.map((e) => {
    const li = trackRow(e.track, { grip: true, extra: [{ icon: 'trash', label: 'Quitar de la cola', run: () => player.removeFromQueue(e.qid) }] });
    // En la cola, tocar una canción salta a ella sin rehacer la cola.
    const main = li.querySelector('.track-main');
    main.replaceWith(h('button', { type: 'button', class: 'track-main', onclick: () => player.jump(e.qid) }, ...main.childNodes));
    return li;
  }));
  sortable(list, (a, b) => player.moveUpcoming(a, b));
  queueSheet.querySelector('.queue').replaceChildren(
    h('h3', null, 'Suena ahora'), current ? h('ul', { class: 'tracks' }, trackRow(current.track)) : h('p', { class: 'note' }, 'Nada todavía.'),
    h('div', { class: 'row-head' }, h('h3', null, 'A continuación'), upcoming.length ? h('button', { type: 'button', class: 'link', onclick: () => player.clearUpcoming() }, 'Vaciar') : ''),
    upcoming.length ? list : h('p', { class: 'note' }, 'No hay nada más en la cola.'));
  markPlaying(queueSheet);
}

// ---------- Pintado ----------
let painted = null;
function paintTrack() {
  const t = s.track;
  mini.hidden = !t;
  document.body.classList.toggle('has-mini', !!t);
  placeVideo();
  if (!t) return;
  const isYt = t.src === 'youtube';
  cover.hidden = isYt;
  if (!isYt) cover.replaceChildren(art(t, '', { large: true }));
  title.textContent = t.title;
  artist.replaceChildren(...[t.src === 'audius' && t.artistRef ? h('a', { href: link('artista', t.artistRef), onclick: leaveTo }, t.artist)
    : t.src === 'archive' && t.albumRef ? h('a', { href: link('disco', t.albumRef), onclick: leaveTo }, t.artist || t.album) : t.artist]);
  source.replaceChildren(t.link ? h('a', { class: 'src', href: t.link, target: '_blank', rel: 'noopener' }, isYt ? ytLogo() : '', SOURCE_NAME[t.src]) : h('span', { class: 'src' }, SOURCE_NAME[t.src]));
  shareBtn.hidden = !t.link;
  miniArt.replaceChildren(art(t));
  miniT1.textContent = t.title;
  miniT2.textContent = t.artist || SOURCE_NAME[t.src];

  painted = t.id;
  const color = (c) => { if (painted === t.id) for (const el of [root, mini]) el.style.setProperty('--tint', c); };
  color(ownTint(t));
  tintOf(t).then(color);

  paintFav();
  paintTime();
}

/** Cierra el reproductor y va a otra pantalla sin dejar un paso atrás de más. */
function leaveTo(e) {
  e.preventDefault();
  const { hash } = new URL(e.currentTarget.href);
  addEventListener('popstate', () => { location.hash = hash; }, { once: true });
  history.back();
}

function paintStatus() {
  placeVideo();
  for (const b of [playBtn, miniPlay]) {
    b.replaceChildren(icon(busy() ? 'pause' : 'play'));
    b.setAttribute('aria-label', busy() ? 'Pausa' : 'Reproducir');
  }
  playBtn.classList.toggle('loading', s.status === 'loading');
  document.body.dataset.status = s.status;
  markPlaying();
}

function paintFav() {
  const on = !!s.track && store.isFav(s.track.id);
  for (const b of [favBtn, miniFav]) paintSaved(b, on);
}

function paintQueueState() {
  const { shuffle, repeat, context } = player.queue;
  shuffleBtn.classList.toggle('on', shuffle);
  shuffleBtn.setAttribute('aria-pressed', shuffle);
  repeatBtn.classList.toggle('on', repeat !== 'off');
  repeatBtn.classList.toggle('one', repeat === 'one');
  repeatBtn.setAttribute('aria-label', { off: 'Repetir: no', all: 'Repetir: la cola', one: 'Repetir: esta canción' }[repeat]);
  from.replaceChildren(...(context ? ['Suena desde', h('b', null, context.name)] : [h('b', null, 'Onda')]));
  paintQueue();
}

/** Al volver a la app: qué ha pasado con el vídeo que sonaba. */
function tellBack(left) {
  const { track, now, same } = left;
  if (!now) return toast(`«${track.title}» no suena fuera de Onda.`, { label: 'Cómo oírla', run: () => awaySheet(track) });
  if (!same) return toast(`«${track.title}» no suena fuera de Onda. He seguido con la cola.`, { label: 'Volver', run: () => player.resume(left) });
  if (s.track === now) toast(`Ahora suena desde ${now.src === 'local' ? 'Mis MP3' : 'Audius'}: ahí no se para al salir.`);
}

export function startPlayerUi() {
  player.on('track', () => { paintTrack(); paintStatus(); paintQueue(); });
  player.on('status', paintStatus);
  player.on('time', () => {
    mini.style.setProperty('--p', s.dur && !s.track?.live ? Math.min(s.time / s.dur, 1) : 0);
    if (open && scrubbing == null) paintTime();
  });
  player.on('reveal', () => { folded = false; placeVideo(); });
  player.on('queue', paintQueueState);
  player.on('error', (e) => toast(e.detail));
  player.on('back', (e) => tellBack(e.detail));
  player.on('locked', (e) => lockedSheet(e.detail));
  player.on('end', () => toast('No hay más canciones en la cola'));
  store.on('change', (e) => { if (e.detail === 'favs') { paintFav(); markSaved(); } });
  paintTrack();
  paintStatus();
  paintQueueState();
}
