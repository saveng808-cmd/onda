// Puente con la app Android. En un navegador normal no hace nada.
// La app abre un canal privado al cargar la página; solo se acepta el que viene de ella
// (sin origen y sin ventana), nunca el de otra página o el del vídeo de YouTube.
import { player } from './player.js';

let port = null;
let asked = 0;
const answers = new Map();

export const native = {
  get on() { return !!port; },
  /** ¿Se puede entrar con una cuenta de Google? Solo en la app, y si el móvil tiene sus servicios. */
  google: false,
  /** Número de esta app Android; 0 en un navegador. */
  version: 0,
  /** ¿Puede enseñar los resultados de YouTube dentro de la app? Desde la versión de diciembre. */
  youtube: false,
  searchYoutube: (q, hint, kind = 'video') => send({ type: 'youtube', q, hint, kind }),
  /** connect.js dice qué hacer con el vídeo elegido ahí. */
  onVideo() {},
  onChannel() {},
  /** main.js dice qué hacer con un enlace compartido. */
  onShare() {},
  /** Permiso de Google para leer YouTube. Con `ask` puede salir la elección de cuenta. */
  auth: ({ ask = false, old = '' } = {}) => new Promise((ok, no) => {
    if (!port) return no(new Error('error'));
    const id = ++asked;
    answers.set(id, (m) => (m.token ? ok(m.token) : no(new Error(m.error || 'error'))));
    port.postMessage(JSON.stringify({ type: 'auth', id, ask, old }));
  }),
  save: (name, text) => port?.postMessage(JSON.stringify({ type: 'save', name, text })),
};

const send = (msg) => port?.postMessage(JSON.stringify(msg));

const ACTIONS = {
  play: () => player.play(),
  pause: () => player.pause(),
  next: () => player.next(),
  prev: () => player.prev(),
  seek: (m) => player.seek(m.time),
  caps: (m) => { native.google = m.google === true; native.youtube = m.youtube === true; native.version = Number(m.version) || 0; dispatchEvent(new Event('onda-app')); },
  auth: (m) => { answers.get(m.id)?.(m); answers.delete(m.id); },
  share: (m) => native.onShare(m.text),
  video: (m) => native.onVideo(m.id),
  channel: (m) => native.onChannel(m.id),
  /** Alto en píxeles de la barra de estado y la de navegación. */
  insets(m) {
    document.documentElement.style.setProperty('--safe-t', `${m.top}px`);
    document.documentElement.style.setProperty('--safe-b', `${m.bottom}px`);
  },
};

function sendTrack() {
  const t = player.state.track;
  if (!t) return;
  send({ type: 'track', title: t.title, artist: t.artist || 'Onda', album: t.album || '', art: t.concert ? '' : t.artBig || t.art || '', live: !!t.live, video: t.src === 'youtube' });
  sendState();
}

function sendState() {
  const s = player.state;
  if (s.track) send({ type: 'state', playing: s.status === 'playing' || s.status === 'loading', time: s.time, dur: s.track.live ? 0 : s.dur || 0 });
}

addEventListener('message', (e) => {
  if (port || e.data !== 'onda-android' || e.origin || e.source || !e.ports[0]) return;
  port = e.ports[0];
  port.onmessage = (m) => { try { const msg = JSON.parse(m.data); ACTIONS[msg.cmd]?.(msg); } catch { /* mensaje roto */ } };
  document.documentElement.classList.add('native');
  player.on('track', sendTrack);
  player.on('status', sendState);
  player.on('seeked', sendState);
  let dur = 0;
  player.on('time', () => { if (Math.round(player.state.dur) !== dur) { dur = Math.round(player.state.dur); sendState(); } });
  send({ type: 'hello' });
  if (player.state.track) sendTrack();
});
