// Mini reproductor, reproductor a pantalla completa y cola.
import { h, icon, iconButton, art, clock, toast, sheet, sortable, ytLogo, SOURCE_NAME } from './dom.js';
import { toggleFav, pickList, trackMenu, trackRow, markPlaying } from './rows.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';

const root = document.getElementById('player');
const mini = document.getElementById('mini');
const s = player.state;
let open = false;
let scrubbing = null;
let queueSheet = null;

// ---------- Dial: la barra de tiempo ----------
const STEPS = [10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];

function dial() {
  const scale = h('div', { class: 'scale' });
  const needle = h('i', { class: 'needle' });
  const track = h('div', { class: 'dial-track', role: 'slider', tabindex: '0', 'aria-label': 'Posición', 'aria-valuemin': '0' }, scale, needle);
  const left = h('span', null, '0:00');
  const right = h('span', null, '');
  const box = h('div', { class: 'dial glass' }, track, h('div', { class: 'dial-foot' }, left, right));
  let drawn = -1;

  const at = (e) => { const b = track.getBoundingClientRect(); return Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1) * s.dur; };
  track.addEventListener('pointerdown', (e) => {
    if (s.track?.live || !s.dur) return;
    track.setPointerCapture(e.pointerId);
    scrubbing = at(e);
    paint();
  });
  track.addEventListener('pointermove', (e) => { if (scrubbing != null) { scrubbing = at(e); paint(); } });
  track.addEventListener('pointerup', () => { if (scrubbing != null) { const to = scrubbing; scrubbing = null; player.seek(to); } });
  track.addEventListener('pointercancel', () => { scrubbing = null; paint(); });
  track.addEventListener('keydown', (e) => {
    const jump = { ArrowLeft: -5, ArrowRight: 5, PageDown: -30, PageUp: 30 }[e.key];
    if (!jump) return;
    e.preventDefault();
    player.seek(s.time + jump);
  });

  function drawScale(dur) {
    drawn = dur;
    scale.replaceChildren();
    if (!dur) { scale.style.setProperty('--minor', '4%'); return; }
    const step = STEPS.find((x) => dur / x <= 6) ?? Math.ceil(dur / 6 / 3600) * 3600;
    scale.style.setProperty('--minor', `${(step / 5 / dur) * 100}%`);
    for (let t = step; t < dur * 0.96; t += step) scale.append(h('span', { vars: { '--at': `${(t / dur) * 100}%` } }, clock(t)));
  }

  function paint() {
    const live = !!s.track?.live;
    const dur = live ? 0 : Math.round(s.dur);
    if (dur !== drawn) drawScale(dur);
    const now = scrubbing ?? s.time;
    box.classList.toggle('live', live);
    needle.style.left = dur ? `${Math.min(now / dur, 1) * 100}%` : live ? '50%' : '0%';
    left.textContent = live ? 'En directo' : clock(now);
    right.textContent = live ? clock(now) : dur ? `−${clock(dur - now)}` : '';
    track.setAttribute('aria-valuemax', dur);
    track.setAttribute('aria-valuenow', Math.round(now));
    track.setAttribute('aria-valuetext', live ? 'En directo' : `${clock(now)} de ${clock(dur)}`);
  }
  return { box, paint };
}

// ---------- Pantalla completa ----------
const seek = dial();
const cover = h('div', { class: 'cover' });
const video = h('div', { class: 'video', hidden: true }, h('div', { id: 'yt-host' }));
const title = h('h2', { class: 'np-title' });
const artist = h('p', { class: 'np-artist' });
const source = h('span', { class: 'np-source' });
const favBtn = iconButton('heart', 'Favorita', () => s.track && toggleFav(s.track));
const playBtn = h('button', { type: 'button', class: 'deck-play', onclick: () => player.toggle() });
const shuffleBtn = iconButton('shuffle', 'Aleatorio', () => { toast(player.toggleShuffle() ? 'Orden aleatorio' : 'En orden'); });
const repeatBtn = iconButton('repeat', 'Repetir', () => { toast({ off: 'Sin repetir', all: 'Repite la cola', one: 'Repite esta canción' }[player.cycleRepeat()]); });
const upNext = h('button', { type: 'button', class: 'up-next', onclick: openQueue });

root.append(
  h('header', null, iconButton('down', 'Cerrar el reproductor', () => history.back()), source, iconButton('more', 'Más opciones', () => s.track && trackMenu(s.track))),
  h('div', { class: 'stage' }, cover, video),
  h('div', { class: 'np-info' }, h('div', { class: 'np-text' }, title, artist), iconButton('addlist', 'Añadir a una lista', () => s.track && pickList(s.track)), favBtn),
  seek.box,
  h('div', { class: 'deck' }, shuffleBtn, iconButton('prev', 'Anterior', () => player.prev()), playBtn, iconButton('next', 'Siguiente', () => player.next()), repeatBtn),
  upNext);

export function openPlayer(e, fromHistory = false) {
  if (open || !s.track) return;
  open = true;
  root.inert = false;
  root.classList.add('on');
  document.body.classList.add('locked');
  if (!fromHistory) history.pushState({ player: true }, '');
  root.querySelector('button').focus({ preventScroll: true });
}

function closePlayer() {
  if (!open) return;
  open = false;
  root.classList.remove('on');
  root.inert = true;
  document.body.classList.remove('locked');
  mini.querySelector('button')?.focus({ preventScroll: true });
  if (s.track?.src === 'youtube' && s.status !== 'paused') {
    player.pause();
    toast('En pausa: YouTube solo puede sonar con el vídeo a la vista');
  }
}
addEventListener('popstate', () => {
  if (open && !history.state?.player) closePlayer();
  else if (!open && history.state?.player) openPlayer(null, true);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !document.querySelector('dialog[open]')) history.back(); });

// ---------- Mini reproductor ----------
const miniArt = h('span', { class: 'mini-art' });
const miniT1 = h('span', { class: 't1' });
const miniT2 = h('span', { class: 't2' });
const miniPlay = h('button', { type: 'button', class: 'ico', onclick: () => { if (s.track?.src === 'youtube') openPlayer(); player.toggle(); } });
mini.append(
  h('button', { type: 'button', class: 'mini-main', 'aria-label': 'Abrir el reproductor', onclick: openPlayer }, miniArt, h('span', { class: 'track-txt' }, miniT1, miniT2)),
  miniPlay, iconButton('next', 'Siguiente', () => player.next()), h('i', { class: 'mini-bar' }));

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
  sortable(list, (from, to) => player.moveUpcoming(from, to));
  queueSheet.querySelector('.queue').replaceChildren(
    h('h3', null, 'Suena ahora'), current ? h('ul', { class: 'tracks' }, trackRow(current.track)) : h('p', { class: 'note' }, 'Nada todavía.'),
    h('div', { class: 'row-head' }, h('h3', null, 'Después'), upcoming.length ? h('button', { type: 'button', class: 'link', onclick: () => player.clearUpcoming() }, 'Vaciar') : ''),
    upcoming.length ? list : h('p', { class: 'note' }, 'No hay nada más en la cola.'));
  markPlaying(queueSheet);
}

// ---------- Pintado ----------
function paintTrack() {
  const t = s.track;
  mini.hidden = !t;
  document.body.classList.toggle('has-mini', !!t);
  if (!t) return;
  const isYt = t.src === 'youtube';
  cover.hidden = isYt;
  video.hidden = !isYt;
  document.body.classList.toggle('yt-on', isYt);
  if (!isYt) cover.replaceChildren(art(t, 'big'));
  title.textContent = t.title;
  artist.replaceChildren(t.src === 'audius' && t.artistRef
    ? h('a', { href: `#/artista/${encodeURIComponent(t.artistRef)}`, onclick: leaveTo }, t.artist)
    : [t.artist, t.album && t.album !== t.title ? t.album : ''].filter(Boolean).join(' · '));
  source.replaceChildren(isYt ? ytLogo() : '', SOURCE_NAME[t.src]);
  miniArt.replaceChildren(art(t));
  miniT1.textContent = t.title;
  miniT2.textContent = t.artist || SOURCE_NAME[t.src];
  if (isYt && s.status === 'loading') openPlayer();
  paintFav();
  seek.paint();
}

/** Cierra el reproductor y va a otra pantalla sin dejar un paso atrás de más. */
function leaveTo(e) {
  e.preventDefault();
  const { hash } = new URL(e.currentTarget.href);
  addEventListener('popstate', () => { location.hash = hash; }, { once: true });
  history.back();
}

function paintStatus() {
  const busy = s.status === 'playing' || s.status === 'loading';
  for (const b of [playBtn, miniPlay]) {
    b.replaceChildren(icon(busy ? 'pause' : 'play'));
    b.setAttribute('aria-label', busy ? 'Pausa' : 'Reproducir');
    b.classList.toggle('loading', s.status === 'loading');
  }
  document.body.dataset.status = s.status;
  markPlaying();
}

function paintFav() {
  const on = !!s.track && store.isFav(s.track.id);
  favBtn.classList.toggle('on', on);
  favBtn.setAttribute('aria-pressed', on);
}

function paintQueueState() {
  const { shuffle, repeat, upcoming } = player.queue;
  shuffleBtn.classList.toggle('on', shuffle);
  shuffleBtn.setAttribute('aria-pressed', shuffle);
  repeatBtn.classList.toggle('on', repeat !== 'off');
  repeatBtn.classList.toggle('one', repeat === 'one');
  repeatBtn.setAttribute('aria-label', { off: 'Repetir: no', all: 'Repetir: la cola', one: 'Repetir: esta canción' }[repeat]);
  upNext.replaceChildren(icon('queue'), h('span', { class: 'grow' }, upcoming.length ? h('span', { class: 't1' }, upcoming[0].track.title) : 'Cola vacía', upcoming.length ? h('span', { class: 't2' }, upcoming[0].track.artist) : ''), upcoming.length ? h('span', { class: 'dim' }, upcoming.length) : '');
  paintQueue();
}

export function startPlayerUi() {
  player.on('track', () => { paintTrack(); paintStatus(); paintQueue(); });
  player.on('status', paintStatus);
  player.on('time', () => {
    mini.style.setProperty('--p', s.dur && !s.track?.live ? Math.min(s.time / s.dur, 1) : 0);
    if (open && scrubbing == null) seek.paint();
  });
  player.on('queue', paintQueueState);
  player.on('error', (e) => toast(e.detail));
  player.on('end', () => toast('No hay más canciones en la cola'));
  store.on('change', (e) => e.detail === 'favs' && paintFav());
  paintTrack();
  paintStatus();
  paintQueueState();
}
