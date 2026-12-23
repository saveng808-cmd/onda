// Une la cola con el sonido: un <audio> para todo y el reproductor oficial para YouTube.
import { Queue } from './queue.js';
import { store } from './store.js';
import { yt, explainYt } from './yt.js';
import { streamUrl } from '../sources/audius.js';
import { radio } from '../sources/radio.js';
import { local } from '../sources/local.js';
import { finder } from '../sources/finder.js';

const bus = new EventTarget();
const audio = new Audio();
audio.preload = 'auto';

const q = new Queue(store.queue());
const state = {
  track: q.current?.track ?? null,
  status: 'paused', // paused | loading | playing | error
  time: store.position(),
  dur: q.current?.track.dur ?? 0,
};

let token = 0;       // descarta respuestas de canciones que ya no suenan
let loaded = false;  // tras abrir la app hay canción, pero aún sin cargar
let retried = false;
let fails = 0;
let seekOnLoad = 0;
let objectUrl = null;
let savedAt = 0;
let tapped = false;          // la ha elegido el usuario, no ha llegado sola
let firstSkipped = null;     // primera que se saltó con la pantalla apagada
const videoOnly = new Set(); // importadas que no están en las fuentes libres

const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
const isYt = () => state.track?.src === 'youtube';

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

async function load(track, { at = 0 } = {}) {
  const mine = ++token;
  loaded = true;
  retried = false;
  Object.assign(state, { track, time: at, dur: track.dur || 0 });
  setStatus('loading');
  emit('track');
  setMediaInfo(track);

  if (track.src === 'find') return void lookFor(track, mine, at);
  if (track.src === 'youtube') {
    clearAudio();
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
  const video = !document.hidden;
  let real = null;
  try { real = await finder.find(track, { video }); } catch (e) {
    if (mine !== token) return;
    if (!e.needsAccount || !tapped) return fail(e.message);
    loaded = false;
    setStatus('paused');
    return emit('locked', track);
  }
  if (mine !== token) return;
  if (real) { swap(track.id, real); return void load(real, { at }); }
  if (video) return fail(`No encuentro «${track.title}».`);
  // Con la pantalla apagada solo valen las fuentes libres: se pasa a la siguiente.
  videoOnly.add(track.id);
  firstSkipped ??= q.current;
  const entry = nextPlayable();
  if (entry) load(entry.track);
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
  firstSkipped = null;
  setStatus('playing');
  if (store.history[0]?.id !== state.track.id) store.addHistory(state.track);
}

function finished() {
  tapped = false;
  const entry = nextPlayable({ auto: true });
  if (entry) return void load(entry.track);
  setTime(0);
  loaded = false;
  setStatus('paused');
}

const needsScreen = (t) => t.src === 'youtube' || (t.src === 'find' && videoOnly.has(t.id));

/** Con la pantalla apagada YouTube no puede sonar: se salta a lo siguiente que sí. */
function nextPlayable(opts) {
  let entry = q.next(opts);
  if (document.hidden) {
    for (let i = 0; entry && needsScreen(entry.track) && i < q.items.length; i++) {
      firstSkipped ??= entry;
      entry = q.next();
    }
    if (firstSkipped && (!entry || needsScreen(entry.track))) {
      // Solo quedan vídeos: se deja el primero preparado para cuando mires el móvil.
      entry = null;
      token++;
      loaded = false;
      q.jump(firstSkipped.qid);
      Object.assign(state, { track: firstSkipped.track, time: 0, dur: 0 });
      firstSkipped = null;
      yt.stop();
      clearAudio();
      setStatus('paused');
      emit('track');
    }
  }
  saveQueue();
  return entry;
}

audio.addEventListener('playing', () => !isYt() && played());
audio.addEventListener('waiting', () => !isYt() && setStatus('loading'));
audio.addEventListener('pause', () => { if (!isYt() && !audio.ended && state.status !== 'error') setStatus('paused'); });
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

yt.hooks.status = (s) => (s === 'playing' ? played() : setStatus(s));
yt.hooks.time = (t, d) => setTime(t, d);
yt.hooks.end = finished;
yt.hooks.error = (code) => fail(explainYt(code));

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

document.addEventListener('visibilitychange', () => { if (document.hidden && isYt()) yt.pause(); });
addEventListener('pagehide', () => { store.savePosition(state.track?.live ? 0 : state.time); store.saveQueue(q); });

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
    firstSkipped = null;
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
    if (isYt()) { emit('reveal'); yt.play(); } // primero a la vista, luego suena
    else audio.play().catch(() => {});
  },
  pause() {
    if (isYt()) yt.pause();
    else audio.pause();
    setStatus('paused');
  },
  toggle() { if (state.status === 'playing' || state.status === 'loading') this.pause(); else this.play(); },

  next() {
    tapped = false;
    const entry = nextPlayable();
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
