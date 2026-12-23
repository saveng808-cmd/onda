// Puente con la app Android. En un navegador normal no hace nada.
// La app abre un canal privado al cargar la página; solo se acepta el que viene de ella
// (sin origen y sin ventana), nunca el de otra página o el del vídeo de YouTube.
import { player } from './player.js';

let port = null;

export const native = {
  get on() { return !!port; },
  /** main.js dice qué hacer con un enlace compartido. */
  onShare() {},
  save: (name, text) => port?.postMessage(JSON.stringify({ type: 'save', name, text })),
};

const send = (msg) => port?.postMessage(JSON.stringify(msg));

const ACTIONS = {
  play: () => player.play(),
  pause: () => player.pause(),
  next: () => player.next(),
  prev: () => player.prev(),
  seek: (m) => player.seek(m.time),
  share: (m) => native.onShare(m.text),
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
