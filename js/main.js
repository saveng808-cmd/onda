import { h, icon, toast } from './ui/dom.js';
import { home, search, disc, album, genre, favorites, stations, recent, mp3, list, settings } from './ui/views.js';
import { artist, profile } from './ui/profile.js';
import { importer, sharedRoute } from './ui/importer.js';
import { library, createSheet } from './ui/library.js';
import { takeShared } from './ui/connect.js';
import { startPlayerUi } from './ui/nowplaying.js';
import { markPlaying } from './ui/rows.js';
import { store } from './core/store.js';
import { native } from './core/native.js';
import { local } from './sources/local.js';
import { youtube } from './sources/youtube.js';

const view = document.getElementById('view');
const tabs = document.getElementById('tabs');

// keep: la pantalla se guarda para volver a ella tal como estaba.
const ROUTES = {
  inicio: { tab: 'inicio', title: 'Onda', make: home, keep: true },
  buscar: { tab: 'buscar', title: 'Buscar · Onda', make: search, keep: true },
  disco: { make: disc, keep: true },
  album: { make: album, keep: true },
  artista: { make: artist, keep: true },
  perfil: { make: profile },
  genero: { make: genre, keep: true },
  biblioteca: { tab: 'biblioteca', title: 'Tu biblioteca · Onda', make: library },
  favoritas: { tab: 'biblioteca', make: favorites },
  emisoras: { tab: 'biblioteca', make: stations },
  historial: { tab: 'biblioteca', make: recent },
  mp3: { tab: 'biblioteca', make: mp3 },
  lista: { tab: 'biblioteca', make: list },
  importar: { tab: 'biblioteca', title: 'Importar listas · Onda', make: importer },
  ajustes: { title: 'Ajustes · Onda', make: settings },
};
const NAV = [['inicio', 'Inicio', 'home'], ['buscar', 'Buscar', 'search'], ['biblioteca', 'Tu biblioteca', 'library']];

const kept = new Map();   // dirección → pantalla
const scrolls = new Map(); // dirección → altura
let shown = null;
let lastTab = 'inicio';

function route() {
  const [name, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const def = ROUTES[name] ?? ROUTES.inicio;
  let arg;
  try { arg = rest.length ? decodeURIComponent(rest.join('/')) : undefined; } catch { arg = undefined; }
  const key = `${ROUTES[name] ? name : 'inicio'}/${arg ?? ''}`;
  if (shown?.key === key) return;

  if (shown) {
    scrolls.set(shown.key, scrollY);
    shown.el.onhide?.();
  }
  let el = kept.get(key);
  if (el) { kept.delete(key); kept.set(key, el); } else {
    if (def.title) document.title = def.title;
    el = def.make(arg);
    if (def.keep) kept.set(key, el);
    if (kept.size > 12) kept.delete([...kept.keys()].find((k) => !/^(inicio|buscar)\//.test(k)));
  }
  if (def.title) document.title = def.title;
  view.replaceChildren(el);
  const first = !shown;
  shown = { key, el };
  el.onshow?.();
  markPlaying(view);
  scrollTo(0, scrolls.get(key) ?? 0);
  if (!first) view.focus({ preventScroll: true });
  if (def.tab) lastTab = def.tab;
  for (const a of tabs.children) a.toggleAttribute('data-on', a.dataset.tab === lastTab);
  for (const a of tabs.children) if (a.dataset.tab === def.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
}

tabs.append(...NAV.map(([id, label, ic]) => h('a', {
  href: `#/${id}`, 'data-tab': id,
  // Tocar la sección en la que ya estás sube al principio.
  onclick: () => { if (shown?.key.startsWith(`${id}/`)) scrollTo({ top: 0, behavior: 'smooth' }); },
}, icon(ic), label)), h('button', { type: 'button', onclick: createSheet }, icon('plus'), 'Crear'));

addEventListener('hashchange', route);

/** Un enlace compartido desde YouTube, WhatsApp… (con la app Android o con la web instalada). */
async function openShared(text) {
  if (await takeShared(text)) return;
  const to = sharedRoute(text);
  if (!to) return toast('Ahí no hay ningún enlace.');
  if (history.state?.player) history.back();
  setTimeout(() => { if (location.hash === to) shown = null; location.hash = to; route(); }, 60);
}
native.onShare = openShared;
const query = new URLSearchParams(location.search);
const shared = ['url', 'text', 'title'].map((k) => query.get(k)).find((v) => /https?:/.test(v ?? ''));
if (location.search) history.replaceState(null, '', location.pathname + location.hash);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (history.state?.player) history.replaceState(null, '');

store.on('full', () => toast('No queda espacio para guardar cambios en este dispositivo.'));

// Las carátulas de tus MP3 tienen que estar listas antes de pintar.
await Promise.race([local.all().catch(() => []), new Promise((ok) => setTimeout(ok, 800))]);
startPlayerUi();
if (shared && !await takeShared(shared)) history.replaceState(null, '', sharedRoute(shared));
route();
youtube.refreshSaved().catch(() => {});

if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
