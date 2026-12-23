// Puente con la app Android. En un navegador normal no hace nada.
// La app abre un canal privado al cargar la página; solo se acepta el que viene de ella
// (sin origen y sin ventana), nunca el de otra página o el del vídeo de YouTube.
import { player } from './player.js';

let port = null;
let asked = 0;
const answers = new Map();
let waiting = null;
let panelId = 0;

export const native = {
  get on() { return !!port; },
  /** ¿Se puede entrar con una cuenta de Google? Solo en la app, y si el móvil tiene sus servicios. */
  google: false,
  /** Número de esta app Android; 0 en un navegador. */
  version: 0,
  /** ¿Puede abrir otras webs dentro de la app para elegir algo en ellas? */
  panel: false,
  /**
   * Abre una web por encima de Onda, tal cual, y espera a que se toque algo que encaje con `pick`.
   * `hosts` son las únicas webs que puede abrir. Con `skip` lleva un botón con ese texto. Con `keep`
   * se queda abierta para la siguiente. Devuelve { url }, { skip: true } o {} si se cierra.
   */
  openPanel: (o) => new Promise((ok) => {
    waiting?.({});
    waiting = ok;
    native.left = false;
    send({ type: 'panel', id: ++panelId, url: o.url, hint: o.hint, pick: o.pick, hosts: o.hosts, skip: o.skip ?? '', keep: !!o.keep });
  }),
  /** Se cerró mientras se preparaba la siguiente. */
  left: false,
  closePanel: () => send({ type: 'panel-close' }),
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
  caps: (m) => { native.google = m.google === true; native.panel = m.panel === true; native.version = Number(m.version) || 0; dispatchEvent(new Event('onda-app')); },
  auth: (m) => { answers.get(m.id)?.(m); answers.delete(m.id); },
  share: (m) => native.onShare(m.text),
  panel: (m) => { if (m.id !== panelId) return; const done = waiting; waiting = null; if (!done) native.left = !m.url && !m.skip; done?.(m.url ? { url: m.url } : m.skip ? { skip: true } : {}); },
  /** Alto en píxeles de la barra de estado y la de navegación. */
  insets(m) {
    document.documentElement.style.setProperty('--safe-t', `${m.top}px`);
    document.documentElement.style.setProperty('--safe-b', `${m.bottom}px`);
  },
};

function sendTrack() {
  const t = player.state.track;
  if (!t) return;
  send({ type: 'track', title: t.title, artist: t.artist || 'Onda', album: t.album || '', art: t.concert ? '' : t.artBig || t.art || '', live: !!t.live, video: t.src === 'youtube' && !player.state.away });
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
