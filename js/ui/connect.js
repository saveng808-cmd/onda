// Conectar YouTube: entrar con Google o traer el vídeo compartiéndolo, sin cuenta ni claves.
import { h, icon, toast, sheet, ytLogo } from './dom.js';
import { account } from '../core/account.js';
import { native } from '../core/native.js';
import { player } from '../core/player.js';
import { finder, queryOf, wantOf } from '../sources/finder.js';
import { youtube, videoId } from '../sources/youtube.js';
import { FINDERS, PROFILE, SONGS, PLATFORMS, readLink, isArtist, isSongs, partOf } from '../core/links.js';

function gLogo() {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.540 0 6.710 1.220 9.210 3.6l6.850-6.850C35.9 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.5 24 9.5z"/><path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z"/><path fill="#FBBC05" d="M10.530 28.590c-.48-1.450-.76-2.990-.76-4.590s.27-3.140.76-4.590l-7.980-6.190C.920 16.460 0 20.120 0 24c0 3.880.920 7.540 2.560 10.780l7.970-6.190z"/><path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.3-8.160 2.3-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z"/></svg>';
  return t.content.firstChild;
}

/** Botón "Continuar con Google" con sus condiciones. `done` se llama al entrar. */
export function googleSignIn(done) {
  const why = h('p', { class: 'note bad', role: 'status', hidden: true });
  const button = h('button', { type: 'button', class: 'btn google', onclick: async () => {
    button.disabled = true;
    why.hidden = true;
    try { await account.signIn(); toast('Cuenta conectada'); done?.(); } catch (e) {
      if (!e.cancelled) {
        why.replaceChildren(e.message, ...(e.unregistered ? [' No es cosa de tu cuenta. Mientras tanto, puedes ', h('a', { href: '#/importar' }, 'traer una lista con su enlace'), '.'] : []));
        why.hidden = false;
      }
    }
    button.disabled = false;
  } }, gLogo(), 'Continuar con Google');
  const ext = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  return h('div', { class: 'sign-in' }, button, why, h('p', { class: 'note small' }, 'Onda solo puede leer. Al continuar aceptas su ', ext(new URL('privacidad.html', document.baseURI).href, 'privacidad'), ' y las ', ext('https://www.youtube.com/t/terms', 'condiciones de YouTube'), '.'));
}

// ---------- Traer un vídeo compartiéndolo ----------
const WAIT = 'onda.esperando';
const searchUrl = (want) => `https://www.youtube.com/results?search_query=${encodeURIComponent(queryOf(want))}`;

function remember(track) {
  const want = track.want ?? track;
  try { localStorage.setItem(WAIT, JSON.stringify({ id: track.id, title: want.title, artist: want.artist, dur: want.dur || 0, at: Date.now() })); } catch { /* sin espacio */ }
}
function waiting() {
  try { const w = JSON.parse(localStorage.getItem(WAIT)); return w && Date.now() - w.at < 15 * 60 * 1000 ? w : null; } catch { return null; }
}

/** Abre YouTube con la búsqueda hecha y recuerda para qué canción es el vídeo que se elija. */
export function searchOutside(track) {
  if (native.panel) return h('button', { type: 'button', class: 'btn', onclick: () => searchInside(queryOf(track.want ?? track), track) }, ytLogo(), 'Buscarla en YouTube');
  return h('a', { class: 'btn', href: searchUrl(track.want ?? track), target: '_blank', rel: 'noopener', onclick: () => remember(track) }, ytLogo(), 'Buscarla en YouTube');
}

const VIDEO = '^https://(www|m|music)\\.youtube\\.com/(watch\\?([^#]*&)?v=|shorts/)[\\w-]{11}';

/** Enseña los resultados de YouTube dentro de la app y devuelve el vídeo que se toque, o null. */
export async function pickVideo(q, hint) {
  const { url } = await native.openPanel({ url: `https://m.youtube.com/results?search_query=${encodeURIComponent(q)}`, pick: VIDEO, hosts: ['youtube.com', 'consent.google.com'], hint });
  const id = url && videoId(url);
  if (!id) return null;
  try { return await youtube.fromLink(id); } catch (e) {
    // Ese no se puede ver aquí: se ofrece volver a los resultados.
    return new Promise((ok) => toast(e.message, { label: 'Elegir otro', run: () => ok(pickVideo(q, hint)) }));
  }
}

/** Se toca un vídeo y suena. Con `track`, es el vídeo de esa canción. */
export async function searchInside(q, track) {
  if (track) remember(track); else localStorage.removeItem(WAIT);
  const video = await pickVideo(q, track ? `Elige el vídeo de «${(track.want ?? track).title}»` : 'Toca un vídeo y sonará en Onda');
  if (!video) return;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (track) give(waiting() ?? track, video);
  else player.playFrom([video], 0, { key: `buscar/${q}`, name: `«${q}»` });
}

/** Abre una plataforma con el artista ya buscado. Devuelve su perfil, 'saltar' o null si se cierra. */
export async function pickProfile(name, p, { skip = '', keep = false } = {}) {
  const f = FINDERS[p];
  const got = await native.openPanel({ url: f.url(name), pick: PROFILE[p], hosts: f.hosts, hint: `${PLATFORMS[p]}: toca el perfil de ${name}`, skip, keep });
  if (got.skip) return 'saltar';
  const l = got.url ? readLink(got.url) : null;
  if (isArtist(l)) return l;
  if (keep) native.closePanel();
  return null;
}

/**
 * Abre la página de un artista en YouTube Music. Al tocar una canción, la dirección lleva la lista
 * con todas: devuelve el enlace a esa lista, "saltar" o null si se cierra. Si era la de un disco, `part`
 * dice cuál. `more` es para seguir sumando: a veces su página solo enseña discos.
 */
export async function pickSongs(l, name, { skip = '', more = false } = {}) {
  const path = l?.handle ? `@${encodeURIComponent(l.handle)}` : l?.channel && `channel/${l.channel}`;
  const got = await native.openPanel({
    url: path ? `https://music.youtube.com/${path}` : FINDERS.youtube.url(name), pick: SONGS, hosts: FINDERS.youtube.hosts, skip,
    hint: more ? 'Toca una canción suya u otro disco' : path ? 'Toca su primera canción y salen todas' : `Entra en ${name} y toca su primera canción`,
  });
  if (got.skip) return 'saltar';
  const list = got.url ? readLink(got.url) : null;
  if (!isSongs(list)) return null;
  const part = partOf(await youtube.playlistName(list.list).catch(() => ''));
  return part ? { ...list, part } : list;
}

/** Pone el vídeo a la canción que lo esperaba. */
function give(wait, video) {
  localStorage.removeItem(WAIT);
  const { title, artist, dur } = wait.want ?? wait;
  player.replace(wait.id, { ...video, want: { title, artist, dur } }, { play: true });
  toast(`Listo: «${title}» ya tiene vídeo`);
}

/** Si el enlace compartido es el vídeo de una canción que se estaba buscando, la pone. */
export async function takeShared(text) {
  const id = videoId(String(text).match(/https?:\/\/\S+/)?.[0] ?? '');
  const wait = waiting();
  if (!id || !wait) return false;
  localStorage.removeItem(WAIT);
  try {
    const video = await youtube.fromLink(id);
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    give(wait, video);
  } catch (e) { toast(e.message); }
  return true;
}

/** Al tocar una canción que solo puede estar en YouTube y aún no hay cuenta. */
export function lockedSheet(track) {
  if (native.panel) return searchInside(queryOf(track.want ?? track), track);
  sheet(track.title, (close) => h('div', { class: 'locked' },
    h('p', null, 'No está en las fuentes libres, pero puedes traerla de YouTube.'),
    account.can ? googleSignIn(() => { close(); player.play(); }) : '',
    account.can ? h('p', { class: 'or' }, 'o sin cuenta') : '',
    h('div', { class: 'btns' }, searchOutside(track)),
    h('p', { class: 'note' }, 'Abre el vídeo, toca Compartir y elige Onda. Se queda guardada en tu lista.')),
  { item: track, sub: track.artist });
}

// ---------- Fuera de la pantalla ----------
/** Un vídeo no puede sonar sin verse: dónde oír esa canción con el móvil guardado. */
export function awaySheet(track) {
  const want = wantOf(track);
  const q = encodeURIComponent(queryOf(want));
  sheet(track.title, (close) => {
    const why = h('p', null, 'YouTube no deja que sus vídeos suenen sin verse. Para oírla con el móvil guardado:');
    const item = (mark, t1, t2, props) => h('li', null, h('a', { onclick: close, ...props }, mark, h('span', { class: 'grow' }, h('span', { class: 't1' }, t1), h('span', { class: 't2' }, t2))));
    const out = { target: '_blank', rel: 'noopener' };
    const mine = item(icon('file'), 'Añadir mi MP3', 'Al apagar la pantalla, Onda cambia sola a él', { href: '#/mp3' });
    finder.free(want).then((t) => {
      if (!t) return;
      why.textContent = `También está en ${t.src === 'local' ? 'Mis MP3' : 'Audius'}: al apagar la pantalla, Onda sigue sola con esa.`;
      mine.remove();
    }).catch(() => {});
    return h('div', { class: 'locked' }, why, h('ul', { class: 'menu picks' },
      item(icon('out'), 'Abrir en Spotify', 'Gratis, con anuncios', { href: `https://open.spotify.com/search/${q}`, ...out }),
      item(ytLogo(), 'Abrir en YouTube Music', 'Hace falta YouTube Premium', { href: track.src === 'youtube' ? `https://music.youtube.com/watch?v=${track.ref}` : `https://music.youtube.com/search?q=${q}`, ...out }),
      mine));
  }, { item: track, sub: 'Con la pantalla apagada' });
}
