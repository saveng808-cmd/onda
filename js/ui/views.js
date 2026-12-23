// Las pantallas. Cada función devuelve un elemento que se va rellenando solo.
import { h, icon, iconButton, art, toast, askName, sheet, sortable, ytLogo, span, logo, share } from './dom.js';
import { trackList, trackRow, shelf, markPlaying, playButton, link } from './rows.js';
import { GENRES, genre as findGenre } from './genres.js';
import { tintOf, ownTint, tone } from './color.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';
import { native } from '../core/native.js';
import { account } from '../core/account.js';
import { googleSignIn, searchInside } from './connect.js';
import { appCard, updateCard } from './update.js';
import { newProfile, artistLink, followKnown } from './profile.js';
import { searchProfiles } from '../sources/profiles.js';
import { artists as whoIs } from '../sources/artists.js';
import { readLink, isArtist } from '../core/links.js';
import { LIKED, resolve, placeArt, savePlace, faceOf } from './places.js';
import { ad } from './ad.js';
import { yt } from '../core/yt.js';
import { audius } from '../sources/audius.js';
import { archive } from '../sources/archive.js';
import { radio } from '../sources/radio.js';
import { local } from '../sources/local.js';
import { youtube, videoId, playlistId } from '../sources/youtube.js';

const count = (n, one, many) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
export const songs = (n) => count(n, 'canción', 'canciones');
const total = (tracks) => { const s = tracks.reduce((a, t) => a + t.dur, 0); return s ? span(s) : ''; };
const countryName = (code) => { try { return new Intl.DisplayNames('es', { type: 'region' }).of(code); } catch { return code; } };
export const empty = (title, text) => h('p', { class: 'empty' }, h('b', null, title), text);
const skeleton = (n, cls = '') => h('div', { class: `wait ${cls}`, role: 'status', 'aria-label': 'Cargando' }, Array.from({ length: n }, () => h('i')));

/** Carga algo y lo pinta en `box`, con su espera y su error con reintento. */
async function fill(box, load, render, { wait = 6, waitCls } = {}) {
  const mine = (box.job = {});
  box.replaceChildren(skeleton(wait, waitCls));
  try {
    const data = await load();
    if (box.job !== mine) return null;
    box.replaceChildren(...[render(data)].flat().filter(Boolean));
    markPlaying(box);
    return data;
  } catch (e) {
    if (box.job !== mine) return null;
    const why = navigator.onLine === false ? 'Sin conexión a internet.' : e.friendly ?? 'Esta fuente no responde.';
    box.replaceChildren(h('p', { class: 'note' }, why, ' ', h('button', { type: 'button', class: 'link', onclick: () => fill(box, load, render, { wait, waitCls }) }, 'Reintentar')));
    return null;
  }
}
const friendly = (fn) => async () => { try { return await fn(); } catch (e) { e.friendly = e.message; throw e; } };

/** Estante horizontal. `kind` dice con qué filtros de Inicio se ve. */
function row(title, load, { more, cls = '', kind = '', from } = {}) {
  const box = h('div');
  const el = h('section', { 'data-kind': kind }, h('div', { class: 'row-head' }, h('h2', null, title), more ? h('a', { class: 'link', href: more }, 'Ver todo') : ''), box);
  // Un estante vacío no aporta nada: se quita entero.
  fill(box, load, (items) => { if (!items.length) el.remove(); return shelf(items, cls, from); }, { wait: 4, waitCls: 'shelf' });
  return el;
}

// ---------- Inicio ----------
const HOME = [['todo', 'Todo'], ['musica', 'Música'], ['radio', 'Radio'], ['directo', 'En directo']];
const RADIO_STYLES = [['pop', 'Radios de pop'], ['rock', 'Radios de rock'], ['dance', 'Radios de baile'], ['news', 'Noticias'], ['classical', 'Radios de clásica']];

export function home() {
  let filter = 'todo';
  let extraFor = null;
  const quick = h('div', { class: 'quick' });
  const radios = h('div');
  const again = h('section', { 'data-kind': 'musica' });
  const promo = ad();
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Mostrar' }, HOME.map(([id, label]) => h('button', { type: 'button', 'data-f': id, 'aria-pressed': id === filter, onclick: () => { filter = id === filter ? 'todo' : id; apply(); scrollTo(0, 0); } }, label)));

  const bars = () => h('span', { class: 'eq', 'aria-hidden': 'true' }, h('u'), h('u'), h('u'));
  const playing = (t) => player.state.track?.id === t.id && player.state.status !== 'error';
  /** Ocho accesos: tus me gusta y lo último que has puesto; si falta, listas, canciones y géneros. */
  const paintQuick = () => {
    const items = [];
    const seen = new Set();
    const put = (key, make) => { if (items.length < 8 && !seen.has(key)) { const el = make(); if (el) { seen.add(key); items.push(el); } } };
    const place = (p) => put(p.key, () => { const r = resolve(p); return r && h('a', { href: r.href, 'data-ctx': r.key }, placeArt(r), h('span', { class: 't1' }, r.title), bars()); });
    if (store.favs.some((t) => !t.live)) place({ key: 'favoritas' });
    store.recents.forEach(place);
    for (const l of store.lists) place({ key: `lista/${l.id}` });
    store.saved.forEach(place);
    for (const t of store.history) put(t.id, () => h('button', { type: 'button', 'data-tid': t.id, onclick: () => (playing(t) ? player.toggle() : player.playFrom([t])) }, art(t), h('span', { class: 't1' }, t.title), bars()));
    for (const g of GENRES) place({ key: `genero/${g.ref}` });
    quick.replaceChildren(...items);
  };
  /** Discos y artistas que ya has puesto y, entre medias, canciones sueltas. */
  const paintAgain = () => {
    const places = store.recents.filter((p) => /^(disco|album|artista)\//.test(p.key)).map(resolve);
    const inPlaces = new Set(places.map((r) => r.title));
    const songsToo = store.history.filter((t) => !t.live && !inPlaces.has(t.artist) && !inPlaces.has(t.album));
    const cards = [
      ...places.map((r) => ({ at: r.at, el: () => h('a', { class: `card${r.round ? ' round' : ''}`, href: r.href, 'data-ctx': r.key }, placeArt(r), h('span', { class: 't2' }, r.label), h('span', { class: 't1' }, r.title), r.artist ? h('span', { class: 't2' }, r.artist) : '') })),
      ...songsToo.slice(0, 14).map((t) => ({ el: () => h('button', { type: 'button', class: 'card', 'data-tid': t.id, onclick: () => (playing(t) ? player.toggle() : player.playFrom([t])) }, art(t), h('span', { class: 't2' }, 'Canción'), h('span', { class: 't1' }, t.title), h('span', { class: 't2' }, t.artist)) })),
    ].slice(0, 16);
    again.empty = cards.length < 3;
    again.replaceChildren(h('h2', null, 'Sumérgete de nuevo en tu música'), h('div', { class: 'shelf big' }, cards.map((c) => c.el())));
  };

  const trending = audius.trending('', 50);
  trending.catch(() => {});
  const rows = h('div', null,
    row('Lo más escuchado', async () => (await trending).slice(0, 14), { more: '#/genero/', cls: 'big', kind: 'musica', from: { key: 'genero/', name: 'Lo más escuchado' } }),
    row('Artistas del momento', async () => audius.artistsOf(await trending).slice(0, 16), { kind: 'musica' }),
    row('Por género', async () => GENRES, { kind: 'musica' }),
    radios,
    row('Conciertos grabados en directo', () => archive.concerts(18), { cls: 'big', kind: 'directo' }),
    row('Discos de sellos independientes', () => archive.labels(18), { kind: 'musica' }));

  const paintRadios = () => { radios.replaceChildren(row(`Radios de ${countryName(store.settings.country)}`, () => radio.top(store.settings.country), { kind: 'radio' })); extraFor = null; apply(); };
  function apply() {
    for (const c of chips.children) c.setAttribute('aria-pressed', c.dataset.f === filter);
    const c = store.settings.country;
    // Las radios por estilo solo se piden al entrar en "Radio".
    if (filter === 'radio' && extraFor !== c) { extraFor = c; radios.append(...RADIO_STYLES.map(([tag, t]) => row(t, () => radio.byTag(tag, c), { kind: 'radio extra' }))); }
    for (const s of el.querySelectorAll('section')) {
      const kinds = s.dataset.kind.split(' ');
      s.hidden = filter === 'todo' ? kinds.includes('extra') : !kinds.includes(filter);
    }
    if (again.empty) again.hidden = true;
    quick.hidden = promo.hidden = filter !== 'todo';
    el.classList.toggle('only', filter === 'directo');
  }

  const el = h('div', { class: 'view' }, h('header', { class: 'top' }, h('a', { href: '#/ajustes', 'aria-label': 'Ajustes' }, logo()), chips), h('h1', { class: 'sr' }, 'Inicio'), updateCard(), quick, promo, again, rows);
  let country = store.settings.country;
  store.on('change', (e) => { if (e.detail === 'settings' && store.settings.country !== country) { country = store.settings.country; paintRadios(); } });
  el.onshow = () => {
    paintQuick();
    paintAgain();
    apply();
    markPlaying(el);
  };
  paintRadios();
  return el;
}

// ---------- Buscar ----------
const FILTERS = [['todo', 'Todo'], ['canciones', 'Canciones'], ['discos', 'Discos y conciertos'], ['radios', 'Radios'], ['youtube', 'YouTube']];
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** La app enseña los resultados de YouTube sin salir de Onda. */
const inside = () => native.panel && !youtube.ready;
const youtubeCard = (q) => h('section', { class: 'yt-card' }, h('button', { type: 'button', class: 'get-app', onclick: () => searchInside(q) },
  ytLogo(), h('span', { class: 'grow' }, h('b', null, `Buscar «${q}» en YouTube`), h('span', { class: 't2' }, 'Toca un vídeo y suena aquí')), icon('search')));

const outside = (q) => h('section', null, h('h2', null, 'Buscar fuera de Onda'),
  h('div', { class: 'btns' }, [...(inside() ? [] : [['YouTube', 'https://www.youtube.com/results?search_query=']]), ['Spotify', 'https://open.spotify.com/search/'], ['SoundCloud', 'https://soundcloud.com/search?q=']]
    .map(([name, base]) => h('a', { class: 'btn', href: base + encodeURIComponent(q), target: '_blank', rel: 'noopener' }, name, icon('out')))),
  h('p', { class: 'note' }, 'Se abren en su propia app, con sus reglas y sus anuncios.'));

export function search(initial = '') {
  let filter = 'todo';
  let query = '';
  let run = 0;
  let typing;
  const input = h('input', { type: 'search', placeholder: '¿Qué quieres escuchar?', 'aria-label': 'Buscar', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar', hidden: true }, FILTERS.map(([id, label]) => h('button', { type: 'button', 'aria-pressed': id === filter, 'data-f': id, onclick: () => { filter = id; for (const c of chips.children) c.setAttribute('aria-pressed', c.dataset.f === id); go(); if (id === 'youtube' && inside()) searchInside(query); } }, label)));
  const title = h('h1', null, 'Buscar');
  const results = h('div');

  const idle = () => {
    run++;
    chips.hidden = true;
    title.hidden = false;
    results.replaceChildren(
      store.searches.length ? h('section', null,
        h('div', { class: 'row-head' }, h('h2', null, 'Búsquedas recientes'), h('button', { type: 'button', class: 'link', onclick: () => { store.clearSearches(); idle(); } }, 'Borrar')),
        h('div', { class: 'btns' }, store.searches.map((s) => h('button', { type: 'button', class: 'btn', onclick: () => { input.value = s; submit(); } }, s)))) : '',
      h('section', null, h('h2', null, 'Explora todo'),
        h('div', { class: 'browse' }, GENRES.map((g) => h('a', { class: 'genre', href: link('genero', g.ref), vars: { '--c': tone(g.cover.h, 0.62) } }, h('b', null, g.title), art(g))))));
  };

  const group = (name, load, render, opts) => {
    const box = h('div');
    const el = h('section', null, h('h2', null, name), box);
    return { el, done: fill(box, load, render, opts) };
  };

  function youtubeGroup(q, freeSongs, mine) {
    const box = h('div');
    const el = h('section', null, h('h2', { class: 'with-logo' }, ytLogo(), 'YouTube'), box);
    const ask = () => fill(box, friendly(() => youtube.search(q)), (t) => (t.length ? trackList(t) : h('p', { class: 'note' }, 'YouTube no encuentra nada.')));
    if (!youtube.ready) {
      box.append(account.can ? googleSignIn(go) : native.version ? appCard('Busca en YouTube sin salir de Onda', 'Instala la versión nueva') : h('p', { class: 'note' }, 'Búscalo en YouTube y pega aquí el enlace del vídeo.'));
      return el;
    }
    yt.preload();
    if (filter === 'youtube') ask();
    else {
      box.append(h('p', { class: 'note' }, 'Buscando antes en las fuentes sin anuncios…'));
      freeSongs.then((n) => {
        if (mine !== run) return;
        if (!n) ask();
        else box.replaceChildren(h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: ask }, `Buscar «${q}» en YouTube`)));
      });
    }
    return el;
  }

  /** El resultado que más se parece a lo escrito, en grande. */
  function topResult(q, tracks, artists, known) {
    const own = store.profiles.find((p) => fold(p.name) === fold(q)) ?? (q.length > 3 && store.profiles.find((p) => fold(p.name).startsWith(fold(q))));
    const same = own ? { ...faceOf(own), name: own.name } : artists.find((a) => fold(a.name) === fold(q));
    const t = tracks[0];
    if (!own && known) {
      const bring = () => followKnown(known);
      return h('div', { class: 'topres wide' }, h('div', { class: 'grow' }, h('button', { type: 'button', onclick: bring }, art({ name: known.name }, 'round'), h('span', { class: 'grow' }, h('span', { class: 't1' }, known.name), h('span', { class: 't2' }, `Artista · ${known.sub}`)))),
        h('button', { type: 'button', class: 'btn solid', onclick: bring }, 'Traer su música'));
    }
    if (same) return h('div', { class: 'topres' }, h('div', { class: 'grow' }, h('a', { href: own ? link('perfil', own.id) : link('artista', same.ref) }, art(same, 'round'), h('span', { class: 'grow' }, h('span', { class: 't1' }, same.name), h('span', { class: 't2' }, 'Artista')))));
    if (!t) return '';
    const play = () => player.playFrom(tracks, 0, { key: `buscar/${q}`, name: `«${q}»` });
    return h('div', { class: 'topres' }, h('div', { class: 'grow' }, h('button', { type: 'button', onclick: play, 'data-tid': t.id }, art(t), h('span', { class: 'grow' }, h('span', { class: 't1' }, t.title), h('span', { class: 't2' }, `Canción · ${t.artist}`)))),
      playButton(tracks, { key: `buscar/${q}`, name: `«${q}»` }));
  }

  function go() {
    const q = query;
    if (!q) return;
    const mine = ++run;
    title.hidden = true;
    const page = readLink(q);
    if (isArtist(page)) { chips.hidden = true; return results.replaceChildren(artistLink(page)); }
    const vid = videoId(q);
    const list = playlistId(q) || /^https:\/\/([\w-]+\.)*spotify\.(com|link)\//.test(q);
    chips.hidden = !!(vid || list);
    const offer = list ? h('section', null, h('a', { class: 'btn solid', href: link('importar', q) }, icon('import'), 'Importar esta lista')) : '';
    if (list && !vid) return results.replaceChildren(offer);
    if (vid) {
      yt.preload();
      return results.replaceChildren(group('Enlace de YouTube', friendly(async () => [await youtube.fromLink(vid)]), (t) => trackList(t), { wait: 1 }).el, offer);
    }
    const all = filter === 'todo';
    const from = { key: `buscar/${q}`, name: `«${q}»` };
    const none = (what) => h('p', { class: 'note' }, `Sin ${what} para «${q}».`);
    const out = [];
    const counts = [];

    if (all || filter === 'canciones') {
      const mineBox = h('div');
      counts.push(local.search(q).then((t) => { if (mine === run && t.length) { mineBox.replaceChildren(h('section', null, h('h2', null, 'Mis MP3'), trackList(t.slice(0, all ? 5 : 100), { from }))); markPlaying(mineBox); } return t.length; }).catch(() => 0));
      const yoursBox = h('div');
      const yourSongs = searchProfiles(q);
      if (yourSongs.length) yoursBox.append(h('section', null, h('h2', null, 'De tus artistas'), trackList(yourSongs.slice(0, all ? 5 : 100), { from })));
      counts.push(yourSongs.length);
      const tracks = audius.search(q, all ? 12 : 50);
      if (all) {
        const top = h('div');
        out.push(top);
        const artists = audius.searchArtists(q).catch(() => []);
        const known = whoIs.known(q).then((k) => k[0], () => null);
        Promise.all([tracks.catch(() => []), artists, known]).then(([t, a, k]) => { if (mine === run) { top.replaceChildren(topResult(q, t, a, k)); markPlaying(top); } });
        const people = h('div');
        artists.then((a) => {
          if (mine !== run) return;
          const yours = store.profiles.filter((p) => fold(p.name).includes(fold(q))).map((p) => ({ kind: 'perfil', ref: p.id, name: p.name, ...faceOf(p) }));
          const rest = a.filter((x) => !store.profileOf(x.ref));
          people.replaceChildren(h('section', null, h('h2', null, 'Artistas'), yours.length + rest.length ? shelf([...yours, ...rest]) : '',
            yours.length ? '' : h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: () => newProfile(q) }, icon('person'), `Crear el perfil de «${q}»`))));
        });
        const g = group('Canciones', () => tracks, (t) => (t.length ? h('ul', { class: 'tracks' }, t.slice(0, 5).map((x, index) => trackRow(x, { list: t, index, from }))) : none('canciones libres')));
        out.push(yoursBox, mineBox, g.el, people);
        counts.push(g.done.then((t) => t?.length ?? 0));
      } else out.push(yoursBox, mineBox, group('Canciones', () => tracks, (t) => (t.length ? trackList(t, { from }) : none('canciones libres'))).el);
    }
    if (all || filter === 'discos') {
      out.push(group('Discos y conciertos', async () => {
        const [a, b] = await Promise.allSettled([archive.search(q, all ? 12 : 40), audius.searchAlbums(q, all ? 6 : 25)]);
        if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
        return [...(a.value ?? []), ...(b.value ?? [])];
      }, (d) => (d.length ? shelf(d, all ? '' : 'grid') : none('discos')), { wait: 4, waitCls: 'shelf' }).el);
    }
    if (all || filter === 'radios') out.push(group('Radios', () => radio.search(q, all ? 4 : 40), (r) => (r.length ? trackList(r) : none('emisoras')), { wait: 3 }).el);
    if (inside() && (all || filter === 'youtube')) out.unshift(youtubeCard(q));
    else if (all || filter === 'youtube') out.push(youtubeGroup(q, Promise.all(counts).then((n) => n.reduce((x, y) => x + y, 0)), mine));
    out.push(outside(q));
    results.replaceChildren(...out);
  }

  function submit() {
    const q = input.value.trim();
    clearTimeout(typing);
    if (!q) { query = ''; return idle(); }
    if (q.length < 2 || q === query) return;
    query = q;
    go();
  }
  const keep = () => { if (query.length > 2 && !/^https?:/.test(query)) store.addSearch(query); };
  input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(submit, 500); });
  input.addEventListener('change', keep);
  results.addEventListener('click', keep);

  idle();
  if (initial) { input.value = initial; submit(); }
  const el = h('div', { class: 'view finder' }, h('header', { class: 'top' }, h('a', { href: '#/ajustes', 'aria-label': 'Ajustes' }, logo()), title),
    h('form', { class: 'searchbox', role: 'search', onsubmit: (e) => { e.preventDefault(); submit(); keep(); input.blur(); } }, icon('search'), input), chips, results);
  el.onshow = () => { if (!query) idle(); markPlaying(el); };
  return el;
}

// ---------- Páginas con portada: discos, artistas, géneros, listas ----------
/**
 * `load` trae los datos y `describe` dice cómo se enseñan:
 * { title, item, tracks, lines, label, actions, links, groups, menu, photo, bare, empty, extra, grip, foot, onMove }
 * `groups` reparte `tracks` en apartados: [{ id, title, note, tracks, alone }]. Suenan todos seguidos, menos los `alone`.
 * `menu` son las opciones de los tres puntos: [{ icon, label, run } o { icon, label, href }].
 */
export function page(key, load, describe, { wait = 8 } = {}) {
  const name = h('span', { class: 'name' });
  let options = [];
  const more = iconButton('more', 'Más opciones', () => sheet(name.textContent, (close) => h('ul', { class: 'menu' }, options.map((o) => h('li', null, o.href
    ? h('a', { href: o.href, target: '_blank', rel: 'noopener', onclick: close }, icon(o.icon), o.label)
    : h('button', { type: 'button', onclick: () => { close(); o.run(); } }, icon(o.icon), o.label))))), { hidden: true });
  const bar = h('header', { class: 'bar' }, iconButton('back', 'Volver', () => history.back()), name, more);
  const body = h('div', { class: 'fill-box' });
  const el = h('div', { class: 'view page' }, bar, body);
  let watcher;

  function render(d) {
    const x = describe(d);
    const place = { key, title: x.title, label: x.label ?? 'Lista', artist: x.item.artist, year: x.item.year, art: x.item.art, art2: x.item.art2, concert: x.item.concert };
    const from = { key, name: x.title, place };
    options = [x.menu ?? []].flat().filter(Boolean);
    more.hidden = !options.length;
    name.textContent = x.title;
    document.title = `${x.title} · Onda`;
    el.style.setProperty('--tint', x.item.cover?.h != null ? tone(x.item.cover.h, 0.5) : ownTint(x.item));
    if (!x.item.cover) tintOf(x.item).then((c) => el.style.setProperty('--tint', c));
    // La palabra más larga decide el tamaño: así no se parte.
    const heading = h('h1', { vars: { '--w': Math.max(...x.title.split(/\s+/).map((w) => w.length)) } }, x.title);
    // La barra de arriba se rellena cuando el título sale de la pantalla.
    watcher?.disconnect();
    watcher = new IntersectionObserver(([e]) => bar.classList.toggle('solid', !e.isIntersecting && e.boundingClientRect.top < 80), { rootMargin: '-64px 0px 0px' });
    watcher.observe(heading);
    const ul = x.tracks.length && !x.groups?.length ? trackList(x.tracks, { from, extra: x.extra, grip: x.grip, source: x.source, bare: x.bare }) : null;
    if (ul && x.grip) sortable(ul, x.onMove);
    return [
      x.photo ? h('div', { class: 'photo' }, art(x.item, '', { large: true }), heading) : h('div', { class: 'hero' }, art(x.item, '', { large: true })),
      x.photo ? '' : heading,
      h('div', { class: 'meta' }, x.lines.filter(Boolean).map((l) => (typeof l === 'string' ? h('span', null, l) : l))),
      h('div', { class: 'actions' }, x.save ? savePlace(place) : '', x.actions ?? '', x.save ? iconButton('share', 'Compartir', () => share(x.title, location.href)) : '', x.tracks.length > 1 ? iconButton('shuffle', 'Reproducir en aleatorio', () => player.playShuffled(x.tracks, from), { class: 'shuffle' }) : ''),
      x.tracks.length ? playButton(x.tracks, from) : '',
      x.links ?? '',
      x.groups?.length ? grouped(x.groups, x.tracks, from) : ul ?? x.empty,
      x.foot ? h('section', null, h('h2', null, 'Sobre el artista'), h('p', { class: 'note' }, x.foot)) : '',
    ].flat();
  }
  el.reload = (quiet) => {
    if (quiet) {
      const paint = (d) => { body.replaceChildren(...render(d).filter(Boolean)); markPlaying(body); };
      const data = load();
      if (data instanceof Promise) data.then(paint, () => {}); else paint(data);
    } else fill(body, load, render, { wait });
  };
  el.reload(false);
  return el;
}

/** Cada apartado enseña las primeras; el resto, al pedirlas. Los abiertos siguen así si la página se repinta. */
const opened = new Set();
function grouped(groups, all, from, first = 10) {
  let start = 0;
  return groups.map((g) => {
    const at = start;
    if (!g.alone) start += g.tracks.length;
    // `alone`: van aparte. Suena la que se toca y luego siguen las demás del artista.
    const rows = (n) => (g.alone ? h('ul', { class: 'tracks' }, g.tracks.slice(0, n).map((t) => trackRow(t, { from, list: [t, ...all], index: 0 }))) : trackList(g.tracks.slice(0, n), { from, all, start: at }));
    const mark = `${from.key}/${g.id}`;
    const box = h('div', null, rows(opened.has(mark) ? Infinity : first));
    const more = g.tracks.length > first && !opened.has(mark) && h('button', { type: 'button', class: 'btn see-all', onclick: () => { opened.add(mark); box.replaceChildren(rows(Infinity)); markPlaying(box); more.remove(); } }, `Ver las ${g.tracks.length}`);
    return h('section', null, g.title, g.note ? h('p', { class: 'note' }, g.note) : '', box, more);
  });
}

export const saveAsList = (title, tracks) => tracks.length > 0 && { icon: 'plus', label: 'Guardar como lista', run: () => { store.createList(title, tracks); toast('Guardada en tus listas'); } };
export const queueAll = (tracks) => tracks.length > 0 && { icon: 'queue', label: 'Añadir a la cola', run: () => { player.addLast(...tracks); toast('Añadido a la cola'); } };
export const openIn = (url, where) => url && { icon: 'out', label: `Abrir en ${where}`, href: url };
/** El autor, con su foto pequeña, como enlace a su página si la tiene. */
const byline = (d) => d.artist && h(d.artistRef ? 'a' : 'span', { class: 'by', href: d.artistRef ? link('artista', d.artistRef) : null }, art({ name: d.artist, art: d.tracks[0]?.artistArt }, 'round'), d.artist);
export const facts = (...parts) => parts.filter(Boolean).join(' • ');

export const disc = (id) => page(`disco/${id}`, () => archive.item(id), (d) => ({
  title: d.title, item: d, tracks: d.tracks, label: d.concert ? 'Concierto' : 'Álbum', save: true, bare: true,
  lines: [byline(d), facts(d.concert ? 'Concierto' : 'Álbum', d.year, songs(d.tracks.length), total(d.tracks))],
  menu: [queueAll(d.tracks), saveAsList(d.title, d.tracks), openIn(d.link, 'Internet Archive')],
  empty: empty('No se puede escuchar aquí', 'Internet Archive no deja escuchar este disco fuera de su web.'),
}));

export const album = (id) => page(`album/${id}`, () => audius.album(id), (d) => ({
  title: d.title, item: d, tracks: d.tracks, label: d.note, save: true, bare: d.note === 'Álbum',
  lines: [byline(d), facts(d.note, songs(d.tracks.length), total(d.tracks))],
  menu: [queueAll(d.tracks), saveAsList(d.title, d.tracks), openIn(d.link, 'Audius')],
  empty: empty('Nada que escuchar', 'Ninguna de estas canciones se puede oír gratis.'),
}));

export const genre = (id = '') => {
  const g = findGenre(id);
  return page(`genero/${g.ref}`, () => audius.trending(g.ref, 60), (tracks) => ({
    title: g.title, item: g, tracks, label: 'Género', lines: ['Lo más escuchado de la semana en Audius', facts(songs(tracks.length), total(tracks))],
    menu: [queueAll(tracks), saveAsList(g.title, tracks)],
    empty: empty('Semana tranquila', 'Esta semana no hay canciones de este género.'),
  }));
};

/** Página de la biblioteca: se repinta cuando cambian sus datos. */
function livePage(key, what, load, describe) {
  const el = page(key, load, describe, { wait: 3 });
  el.reload(true);
  el.onhide = store.on('change', (e) => { if (e.detail === what) el.reload(true); });
  return el;
}

export const favorites = () => livePage('favoritas', 'favs', () => store.favs.filter((t) => !t.live), (tracks) => ({
  title: LIKED.title, item: LIKED, tracks, source: true, lines: [facts('Lista', songs(tracks.length), total(tracks))], menu: [queueAll(tracks)],
  empty: empty('Aún no hay canciones', 'Toca + en una canción que te guste y la tendrás aquí.'),
}));

export const stations = () => livePage('emisoras', 'favs', () => store.favs.filter((t) => t.live), (tracks) => ({
  title: 'Tus emisoras', item: { title: 'Tus emisoras', cover: { iconName: 'radio', h: 158 } }, tracks, lines: [count(tracks.length, 'emisora', 'emisoras')],
  empty: empty('Aún no hay emisoras', 'Toca + mientras suena una radio y la tendrás aquí.'),
}));

export const recent = () => livePage('historial', 'history', () => store.history, (tracks) => ({
  title: 'Escuchado hace poco', item: { title: 'Historial', cover: { iconName: 'clock', h: 208 } }, tracks, source: true, lines: [songs(tracks.length)],
  menu: [tracks.length > 0 && { icon: 'trash', label: 'Borrar historial', run: () => store.clearHistory() }],
  empty: empty('Todavía nada', 'Lo que vayas escuchando aparecerá aquí.'),
}));

/** Aviso de las importadas que todavía no se han buscado. */
function missing(tracks) {
  const n = tracks.filter((t) => t.src === 'find').length;
  if (!n) return '';
  const what = n === 1 ? '1 se busca al ponerla' : `${n} se buscan al ponerlas`;
  return youtube.ready ? `${what} (YouTube deja 100 búsquedas al día)` : h('span', null, `${n} no ${n === 1 ? 'está' : 'están'} en las fuentes libres. Tócala${n === 1 ? '' : 's'} para traerla${n === 1 ? '' : 's'} de YouTube`, account.can ? [' o ', h('a', { class: 'link on', href: '#/ajustes' }, 'entra con Google')] : '');
}

export function list(id) {
  let sorting = false;
  const el = livePage(`lista/${id}`, 'lists', () => store.list(id), (l) => {
    if (!l) return { title: 'Lista borrada', item: { title: '' }, tracks: [], lines: [], empty: empty('Esta lista ya no existe', 'Puede que la hayas borrado.') };
    return {
      title: l.name, item: l.tracks[0] ? { ...l.tracks[0], title: l.name } : { title: l.name }, tracks: l.tracks, source: true, grip: sorting,
      onMove: (a, b) => store.moveInList(id, a, b),
      extra: (t) => [{ icon: 'trash', label: 'Quitar de esta lista', run: () => store.removeFromList(id, t.id) }],
      lines: [facts('Lista', songs(l.tracks.length), total(l.tracks)), missing(l.tracks)],
      actions: [
        l.yt ? h('a', { class: 'ico', href: link('importar', `https://www.youtube.com/playlist?list=${l.yt}`), 'aria-label': 'Traer lo nuevo de YouTube', title: 'Traer lo nuevo de YouTube' }, icon('refresh')) : '',
        l.tracks.length > 1 ? iconButton('sort', 'Ordenar', () => { sorting = !sorting; el.reload(true); }, { 'aria-pressed': sorting, class: sorting ? 'on' : '' }) : '',
      ],
      menu: [
        queueAll(l.tracks),
        { icon: 'pencil', label: 'Cambiar nombre', run: () => askName('Cambiar nombre', l.name, (n) => store.renameList(id, n)) },
        { icon: 'trash', label: 'Borrar lista', run: () => { const undo = store.deleteList(id); history.back(); toast(`Lista «${l.name}» borrada`, { label: 'Deshacer', run: undo }); } },
      ],
      empty: empty('Lista vacía', 'Abre las opciones de una canción y elige «Añadir a una lista».'),
    };
  });
  return el;
}

export function mp3() {
  const picker = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav', multiple: true, hidden: true });
  const label = h('span', null, 'Añadir archivos');
  const add = h('button', { type: 'button', class: 'btn', onclick: () => picker.click() }, icon('plus'), label);
  const item = { title: 'Mis MP3', cover: { iconName: 'file', h: 28 } };
  const el = page('mp3', () => local.all(), (tracks) => {
    const mb = tracks.reduce((a, t) => a + (t.size || 0), 0) / 1048576;
    return {
      title: 'Mis MP3', item, tracks,
      lines: [tracks.length ? `${songs(tracks.length)}, ${mb < 1 ? 'menos de 1' : mb.toLocaleString('es', { maximumFractionDigits: 0 })} MB` : 'Suenan sin conexión'],
      actions: h('span', { style: 'padding-left:12px' }, add),
      extra: (t) => [{ icon: 'trash', label: 'Borrar de Onda', run: async () => { await local.remove(t.ref); toast('Borrada de Onda. El archivo original no se toca.'); el.reload(false); } }],
      empty: empty('Trae tu música', 'Añade los MP3 que tengas en el móvil. Se guardan dentro de Onda y suenan sin conexión.'),
    };
  }, { wait: 3 });
  el.append(picker);
  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    if (!files.length) return;
    add.disabled = true;
    try {
      const r = await local.add(files, (i, n) => { label.textContent = `Guardando ${i} de ${n}`; });
      toast([r.added && count(r.added, 'canción añadida', 'canciones añadidas'), r.repeated && count(r.repeated, 'ya estaba', 'ya estaban'), r.bad && count(r.bad, 'no se puede reproducir', 'no se pueden reproducir')].filter(Boolean).join(', '));
    } catch (e) {
      toast(e?.name === 'QuotaExceededError' ? 'No queda espacio en el dispositivo.' : 'No se han podido guardar los archivos.');
    }
    picker.value = '';
    add.disabled = false;
    label.textContent = 'Añadir archivos';
    el.reload(false);
  });
  return el;
}

// ---------- Ajustes ----------
const ACCENTS = [['verde', 'Verde'], ['coral', 'Coral'], ['lima', 'Lima'], ['menta', 'Menta'], ['cielo', 'Cielo'], ['lila', 'Lila'], ['rosa', 'Rosa']];
const COUNTRIES = ['ES', 'AR', 'BO', 'BR', 'CL', 'CO', 'CR', 'CU', 'DE', 'DO', 'EC', 'FR', 'GB', 'GT', 'HN', 'IT', 'MX', 'NI', 'PA', 'PE', 'PR', 'PT', 'PY', 'SV', 'US', 'UY', 'VE'];

export function settings() {
  const accents = h('div', { class: 'accents', role: 'group', 'aria-label': 'Color' }, ACCENTS.map(([id, label]) => h('button', {
    type: 'button', 'data-accent': id, 'aria-pressed': store.settings.accent === id,
    onclick: (e) => { store.set('accent', id); window.applyAccent(id); for (const b of accents.children) b.setAttribute('aria-pressed', b === e.currentTarget); },
  }, h('i'), label)));

  const codes = [...new Set([store.settings.country, ...COUNTRIES])].map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const country = h('select', { id: 'country', onchange: () => store.set('country', country.value) }, codes.map(([c, n]) => h('option', { value: c, selected: c === store.settings.country }, n)));

  const key = h('input', { id: 'ytkey', type: 'password', value: store.settings.ytKey, autocomplete: 'off', spellcheck: 'false', placeholder: 'Pega aquí tu clave' });
  const keyForm = h('form', { class: 'inline', onsubmit: async (e) => {
    e.preventDefault();
    store.set('ytKey', key.value.trim());
    if (!key.value.trim()) return toast('Clave quitada');
    try { await youtube.search('música', 1); toast('Clave guardada: ya puedes buscar en YouTube'); } catch (err) { toast(err.message); }
  } }, key, h('button', { class: 'btn' }, 'Guardar'));

  const importer = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    if (!importer.files[0]) return;
    try { const r = store.importData(await importer.files[0].text()); toast(`Copia recuperada: ${count(r.lists, 'lista nueva', 'listas nuevas')} y ${count(r.favs, 'me gusta', 'me gusta')}`); } catch (e) { toast(e.message); }
    importer.value = '';
  } });
  const exportNow = () => {
    const file = `onda-${new Date().toISOString().slice(0, 10)}.json`;
    if (native.on) return native.save(file, store.exportData());
    const url = URL.createObjectURL(new Blob([store.exportData()], { type: 'application/json' }));
    h('a', { href: url, download: file }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const android = /Android/.test(navigator.userAgent) && !native.on;

  return h('div', { class: 'view settings' },
    h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back()), h('h1', null, 'Ajustes')),
    android ? appCard('Onda para Android', 'Sigue sonando con la pantalla apagada') : updateCard(),
    h('section', null, h('h2', null, 'Color'), accents),
    h('section', null, h('h2', null, h('label', { for: 'country' }, 'País de las radios')), country),
    youtubeSettings(key, keyForm, out),
    h('section', null, h('h2', null, 'Copia de seguridad'), h('p', null, 'Guarda tus canciones, listas, discos y artistas en un archivo. Los MP3 no se incluyen.'),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: exportNow }, 'Guardar copia'), h('button', { type: 'button', class: 'btn', onclick: () => importer.click() }, 'Recuperar copia'), importer)),
    h('section', null, h('h2', null, 'De dónde sale la música'), h('ul', null,
      h('li', null, out('https://audius.co', 'Audius'), ': canciones publicadas por sus artistas.'),
      h('li', null, out('https://archive.org/details/etree', 'Internet Archive'), ': conciertos con permiso de los grupos y discos de sellos de internet.'),
      h('li', null, out('https://www.radio-browser.info', 'Radio Browser'), ': directorio abierto de emisoras.'),
      h('li', null, out('https://www.wikidata.org', 'Wikidata'), ' y ', out('https://musicbrainz.org', 'MusicBrainz'), ': los enlaces de cada artista.'))));
}

/** En la app se entra con Google. En la web queda la clave, para quien la quiera. */
function youtubeSettings(key, keyForm, out) {
  const box = h('div');
  const paint = () => box.replaceChildren(...(account.on
    ? [h('p', null, 'Estás dentro con tu cuenta de Google. Onda puede ver tus listas y buscar vídeos, nada más.'),
      h('div', { class: 'btns' }, h('a', { class: 'btn', href: '#/importar' }, icon('import'), 'Importar mis listas'), h('button', { type: 'button', class: 'btn', onclick: async () => { await account.signOut(); toast('Has salido de tu cuenta'); paint(); } }, 'Salir'))]
    : account.can ? [h('p', null, 'Entra para importar tus listas y buscar en YouTube.'), googleSignIn(paint)]
      : [h('p', null, 'Para traer un vídeo o una lista, pega su enlace en Buscar. No hace falta ninguna cuenta.')]));
  paint();
  return h('section', null, h('h2', { class: 'with-logo' }, ytLogo(), 'YouTube'), box,
    h('p', { class: 'note' }, 'Los vídeos suenan en el reproductor de YouTube, con sus anuncios y con la pantalla encendida. Al apagarla, Onda sigue con la siguiente canción que no sea un vídeo.'),
    native.google ? '' : h('details', null, h('summary', null, 'Avanzado: buscar con una clave de API'), h('ol', null,
      h('li', null, 'Entra en ', out('https://console.cloud.google.com/projectcreate', 'Google Cloud'), ' con tu cuenta y crea un proyecto.'),
      h('li', null, 'Activa la ', out('https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'YouTube Data API v3'), '.'),
      h('li', null, 'En ', out('https://console.cloud.google.com/apis/credentials', 'Credenciales'), ', crea una clave de API.'),
      h('li', null, 'Restríngela a YouTube Data API v3 y a esta web: ', h('code', null, `${location.origin}/*`))),
    h('label', { for: 'ytkey' }, 'Clave de API'), keyForm,
    h('p', { class: 'note' }, 'Se guarda solo en este dispositivo.')),
    h('p', { class: 'note' }, out('https://www.youtube.com/t/terms', 'Condiciones de YouTube'), ' · ', out('https://policies.google.com/privacy', 'Privacidad de Google'), ' · ', out(new URL('privacidad.html', document.baseURI).href, 'Privacidad de Onda')));
}
