// Une la cola con el sonido: un <audio> para todo y el reproductor oficial para YouTube.
import { Queue } from './queue.js';
import { store } from './store.js';
import { yt, explainYt } from './yt.js';
import { streamUrl } from '../sources/audius.js';
import { radio } from '../sources/radio.js';
import { local } from '../sources/local.js';
import { finder, wantOf } from '../sources/finder.js';

const bus = new EventTarget();
const audio = new Audio();
audio.preload = 'auto';

const q = new Queue(store.queue());
const state = {
  track: q.current?.track ?? null,
  status: 'paused', // paused | loading | playing | error
  time: store.position(),
  dur: q.current?.track.dur ?? 0,
  away: false, // el vídeo de la canción actual no se ve: se le busca relevo
};

let token = 0;       // descarta respuestas de canciones que ya no suenan
let loaded = false;  // tras abrir la app hay canción, pero aún sin cargar
let retried = false;
let fails = 0;
let seekOnLoad = 0;
let objectUrl = null;
let savedAt = 0;
let tapped = false;          // la ha elegido el usuario, no ha llegado sola
let relaying = false;        // buscando con qué seguir fuera de la pantalla
let left = null;             // el vídeo que se dejó al salir, para contarlo a la vuelta
let wanted = false;          // el vídeo no se ha pausado, aunque esté con un anuncio
let going = 0;               // cuándo se tocó algo que se abre fuera de Onda

const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
const isYt = () => state.track?.src === 'youtube';
const busy = () => state.status === 'playing' || state.status === 'loading';

function setStatus(status) {
  if (state.status === status) return;
  state.status = status;
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = status === 'playing' || status === 'loading' ? 'playing' : 'paused';
  emit('status');
}

function setTime(time, dur) {
  state.time = time;
  if (dur) state.dur = dur;
  emit('time');
  if (Math.abs(time - savedAt) >= 5) { savedAt = time; store.savePosition(state.track?.live ? 0 : time); }
}

function saveQueue() { store.saveQueue(q); emit('queue'); }

async function sourceUrl(track) {
  if (track.src === 'audius') return streamUrl(track.ref);
  if (track.src === 'local') return local.url(track.ref);
  return track.url;
}

/** Un vídeo, o una importada que podría estar solo en vídeo. */
const needsScreen = (t) => t.src === 'youtube' || t.src === 'find';

async function load(track, { at = 0 } = {}) {
  if (document.hidden && needsScreen(track)) return relay(at);
  const mine = ++token;
  relaying = state.away = false;
  loaded = true;
  retried = false;
  Object.assign(state, { track, time: at, dur: track.dur || 0 });
  setStatus('loading');
  emit('track');
  setMediaInfo(track);

  if (track.src === 'find') return void lookFor(track, mine, at);
  if (track.src === 'youtube') {
    clearAudio();
    wanted = true;
    try { await yt.load(track.ref, at); } catch (e) { if (mine === token) fail(e.message); }
    return;
  }
  yt.stop();
  let url;
  try { url = await sourceUrl(track); } catch (e) { if (mine === token) fail(e.message); return; }
  if (mine !== token) return;
  startAudio(url, at);
  if (track.src === 'radio') radio.countClick(track.ref);
}

/** Una canción importada: se busca, se cambia por la encontrada en todas partes y suena. */
async function lookFor(track, mine, at) {
  clearAudio();
  yt.stop();
  let real = null;
  try { real = await finder.find(track); } catch (e) {
    if (mine !== token) return;
    if (document.hidden) return void relay(at);
    if (!e.needsAccount || !tapped) return fail(e.message);
    loaded = false;
    setStatus('paused');
    return emit('locked', track);
  }
  if (mine !== token) return;
  if (real) { swap(track.id, real); return void load(real, { at }); }
  fail(`No encuentro «${track.title}».`);
}

/**
 * Fuera de la pantalla YouTube no puede sonar. Se sigue con la primera de la cola que sí: la misma
 * canción, si está en tus MP3 o en Audius, o una de las siguientes. Si no hay ninguna, se queda en pausa.
 */
async function relay(at = 0) {
  const mine = ++token;
  const first = q.current;
  const kept = loaded && isYt() && state.track === first.track;
  relaying = true;
  wanted = false;
  if (kept) yt.pause(); else { yt.stop(); clearAudio(); }
  Object.assign(state, { track: first.track, time: at, dur: first.track.dur || (kept ? state.dur : 0) });
  setStatus('loading');
  // Si tarda, la app Android tiene que saberlo ya: solo deja empezar a sonar nada más salir.
  const slow = setTimeout(() => { if (mine === token) { state.away = true; emit('track'); } }, 300);
  const order = [...q.items.slice(q.index), ...(q.repeat === 'off' ? [] : q.items.slice(0, q.index))];
  for (let i = 0, n = 1; i < order.length; i += n, n = 6) {
    const some = order.slice(i, i + n);
    const real = await Promise.all(some.map((e) => (needsScreen(e.track) ? finder.free(wantOf(e.track)).catch(() => null) : e.track)));
    if (mine !== token) return void clearTimeout(slow);
    if (!document.hidden) { clearTimeout(slow); return void load(first.track, { at }); } // ya ha vuelto
    const k = real.findIndex(Boolean);
    if (k < 0) continue;
    clearTimeout(slow);
    const same = some[k] === first;
    leave(first, at, real[k], same);
    q.jump(some[k].qid);
    if (some[k].track.src === 'find') swap(some[k].track.id, real[k]);
    some[k].track = real[k]; // un vídeo solo se cambia en la cola: en tus listas sigue igual
    saveQueue();
    return void load(real[k], { at: same && !(real[k].dur && at > real[k].dur - 5) ? at : 0 });
  }
  clearTimeout(slow);
  relaying = false;
  loaded = kept;
  leave(first, at, null, false);
  setStatus('paused');
  emit('track');
}

/** Apunta qué vídeo se dejó. Si van varios, cuenta el primero que se quedó sin sonar. */
function leave({ track, qid }, at, now, same) {
  if (!left || left.same) left = { track, qid, at, same };
  left.now = now;
}

function swap(id, real) {
  for (const e of q.items) if (e.track.id === id) e.track = real;
  saveQueue();
  store.replaceTracks(new Map([[id, real]]));
}

function startAudio(url, at) {
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  if (url.startsWith('blob:')) objectUrl = url;
  seekOnLoad = at;
  audio.src = url;
  audio.play().catch((e) => { if (e.name === 'NotAllowedError') setStatus('paused'); }); // el resto llega por 'error'
}

function clearAudio() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
}

function fail(message) {
  fails++;
  setStatus('error');
  emit('error', navigator.onLine === false && state.track?.src !== 'local' ? 'No hay conexión a internet.' : message);
  const mine = token;
  // Salta a la siguiente, pero sin recorrer la cola entera si todo falla.
  if (state.track?.live || fails > 3 || navigator.onLine === false || q.peekNext() < 0) return;
  setTimeout(() => { if (mine === token && state.status === 'error') player.next(); }, 1800);
}

function played() {
  fails = 0;
  setStatus('playing');
  if (isYt()) finder.free(wantOf(state.track)).catch(() => {}); // por si luego se apaga la pantalla
  if (store.history[0]?.id !== state.track.id) store.addHistory(state.track);
}

function finished() {
  tapped = false;
  const entry = q.next({ auto: true });
  saveQueue();
  if (entry) return void load(entry.track);
  setTime(0);
  wanted = false;
  loaded = false;
  setStatus('paused');
}

audio.addEventListener('playing', () => !isYt() && played());
audio.addEventListener('waiting', () => !isYt() && setStatus('loading'));
audio.addEventListener('pause', () => { if (!isYt() && !relaying && !audio.ended && state.status !== 'error') setStatus('paused'); });
audio.addEventListener('ended', () => !isYt() && finished());
audio.addEventListener('timeupdate', () => {
  if (isYt() || seekOnLoad || !audio.hasAttribute('src')) return;
  setTime(audio.currentTime);
});
audio.addEventListener('loadedmetadata', () => {
  if (seekOnLoad && !state.track?.live) audio.currentTime = seekOnLoad;
  seekOnLoad = 0;
});
audio.addEventListener('durationchange', () => {
  if (isYt() || !Number.isFinite(audio.duration) || state.track?.live) return;
  state.dur = audio.duration;
  emit('time');
  updatePosition();
});
audio.addEventListener('seeked', updatePosition);
audio.addEventListener('error', () => {
  if (isYt() || !audio.hasAttribute('src')) return;
  if (!retried && state.track.src !== 'local') {
    retried = true;
    const mine = token;
    const at = state.track.live ? 0 : state.time;
    setTimeout(async () => { if (mine === token) startAudio(await sourceUrl(state.track), at); }, 700);
    return;
  }
  fail(state.track.live ? 'La emisora no responde ahora mismo.' : `No se puede reproducir «${state.track.title}».`);
});

yt.hooks.status = (s, sure = true) => {
  if (relaying) return;
  if (s === 'playing' && document.hidden) return yt.pause();
  if (sure) wanted = s !== 'paused';
  if (s === 'playing') played(); else setStatus(s);
};
yt.hooks.time = (t, d) => setTime(t, d);
yt.hooks.end = finished;
yt.hooks.error = (code) => { if (relaying) return; wanted = false; fail(explainYt(code)); };

// --- Controles de la pantalla de bloqueo y los auriculares ---
function setMediaInfo(track) {
  if (!('mediaSession' in navigator) || track.src === 'youtube') return;
  const cover = track.src === 'local' ? local.coverUrl(track.ref) : track.art;
  navigator.mediaSession.metadata = new MediaMetadata({ // en la app Android esto lo hace core/native.js
    title: track.title, artist: track.artist || 'Onda', album: track.album || '',
    artwork: cover ? [{ src: cover, sizes: '480x480' }] : [{ src: new URL('icons/icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }],
  });
}

function updatePosition() {
  if (!navigator.mediaSession?.setPositionState || isYt()) return;
  try {
    if (state.track?.live || !(audio.duration > 0) || !Number.isFinite(audio.duration)) navigator.mediaSession.setPositionState();
    else navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: 1 });
  } catch { /* algunos navegadores lo rechazan */ }
}

if ('mediaSession' in navigator) {
  const actions = {
    play: () => player.play(), pause: () => player.pause(),
    previoustrack: () => player.prev(), nexttrack: () => player.next(),
    seekto: (d) => player.seek(d.seekTime),
  };
  for (const [name, fn] of Object.entries(actions)) {
    try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* no disponible */ }
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    if (state.away) { state.away = false; emit('track'); }
    if (left) emit('back', left);
    left = null;
  } else if (isYt()) {
    // Si ha salido a abrir otra cosa, o se está cerrando, no toca seguir con otra canción.
    if ((busy() || wanted) && Date.now() - going > 4000) relay(state.time); else yt.pause();
  }
});
addEventListener('click', (e) => { if (e.target.closest?.('a[target="_blank"], input[type="file"]')) going = Date.now(); }, true);
addEventListener('pagehide', () => { going = Date.now(); store.savePosition(state.track?.live ? 0 : state.time); store.saveQueue(q); });

function enqueue(how, tracks) {
  const empty = !state.track;
  q[how](...tracks);
  saveQueue();
  if (!empty || !q.current) return;
  Object.assign(state, { track: q.current.track, time: 0, dur: q.current.track.dur });
  emit('track');
}

export const player = {
  state,
  queue: q,
  on(type, fn) { bus.addEventListener(type, fn); return () => bus.removeEventListener(type, fn); },

  /** Reproduce una lista a partir de una posición. `from.place` es la pantalla de la que sale. */
  playFrom(tracks, start = 0, from = null) {
    const context = from && { key: from.key, name: from.name };
    if (from?.place) store.visit(from.place);
    fails = 0;
    left = null;
    tapped = true;
    const entry = q.set(tracks, start, context);
    saveQueue();
    if (entry) load(entry.track);
  },
  playShuffled(tracks, context) {
    if (!tracks.length) return;
    q.setShuffle(true);
    this.playFrom(tracks, Math.floor(Math.random() * tracks.length), context);
  },

  play() {
    if (!state.track) return;
    tapped = true;
    // Una emisora en pausa se vuelve a conectar para seguir en directo.
    if (!loaded || state.status === 'error' || state.track.live) return void load(state.track, { at: state.track.live ? 0 : state.time });
    if (isYt() && document.hidden) return void relay(state.time);
    if (isYt()) { emit('reveal'); yt.play(); } // primero a la vista, luego suena
    else audio.play().catch(() => {});
  },
  pause() {
    wanted = false;
    if (relaying) { token++; relaying = false; loaded = false; }
    if (isYt()) yt.pause();
    else audio.pause();
    setStatus('paused');
  },
  toggle() { if (busy()) this.pause(); else this.play(); },

  next() {
    tapped = false;
    const entry = q.next();
    saveQueue();
    if (entry) load(entry.track);
    else if (!document.hidden) emit('end');
  },
  prev() {
    if (state.time > 4 && !state.track?.live) return this.seek(0);
    const entry = q.prev();
    saveQueue();
    if (entry) load(entry.track);
  },
  jump(qid) {
    tapped = true;
    const entry = q.jump(qid);
    saveQueue();
    if (entry) load(entry.track);
  },
  /** Vuelve al vídeo que se dejó al salir, por donde iba. */
  resume({ qid, track, at }) {
    const entry = q.jump(qid);
    if (!entry) return this.playFrom([track]);
    tapped = true;
    entry.track = track;
    saveQueue();
    load(track, { at });
  },
  seek(s) {
    if (state.track?.live || !state.dur) return;
    const to = Math.min(Math.max(s, 0), Math.max(state.dur - 0.5, 0));
    state.time = to;
    if (loaded) { if (isYt()) yt.seek(to); else if (audio.readyState > 0) audio.currentTime = to; else seekOnLoad = to; }
    emit('time');
    emit('seeked');
  },

  /** Cambia una canción por otra versión, también en la cola. Si es la que suena, empieza la nueva. */
  replace(id, real, { play = false } = {}) {
    const now = state.track?.id === id;
    swap(id, real);
    if (now) load(real);
    else if (play) this.playFrom([real]);
  },

  addNext(...tracks) { enqueue('addNext', tracks); },
  addLast(...tracks) { enqueue('addLast', tracks); },
  removeFromQueue(qid) { if (q.remove(qid)) saveQueue(); },
  moveUpcoming(from, to) { q.moveUpcoming(from, to); saveQueue(); },
  clearUpcoming() { q.clearUpcoming(); saveQueue(); },
  toggleShuffle() { q.setShuffle(!q.shuffle); saveQueue(); return q.shuffle; },
  cycleRepeat() { const r = q.cycleRepeat(); saveQueue(); return r; },
};
