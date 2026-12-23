// Las pantallas. Cada función devuelve un elemento que se va rellenando solo.
import { h, icon, iconButton, art, toast, askName, sheet, sortable, ytLogo, span, logo } from './dom.js';
import { trackList, trackRow, shelf, markPlaying, playButton, link } from './rows.js';
import { GENRES, genre as findGenre } from './genres.js';
import { tintOf, ownTint, tone } from './color.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';
import { native } from '../core/native.js';
import { account } from '../core/account.js';
import { googleSignIn } from './connect.js';
import { appCard, updateCard } from './update.js';
import { yt } from '../core/yt.js';
import { audius } from '../sources/audius.js';
import { archive } from '../sources/archive.js';
import { radio } from '../sources/radio.js';
import { local } from '../sources/local.js';
import { youtube, videoId, playlistId } from '../sources/youtube.js';

const count = (n, one, many) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
const songs = (n) => count(n, 'canción', 'canciones');
const total = (tracks) => { const s = tracks.reduce((a, t) => a + t.dur, 0); return s ? span(s) : ''; };
const countryName = (code) => { try { return new Intl.DisplayNames('es', { type: 'region' }).of(code); } catch { return code; } };
const empty = (title, text) => h('p', { class: 'empty' }, h('b', null, title), text);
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

const LIKED = { title: 'Tus favoritas', cover: { iconName: 'heart', h: 258 } };

export function home() {
  let filter = 'todo';
  let extraFor = null;
  const hello = h('h1');
  const quick = h('div', { class: 'quick' });
  const radios = h('div');
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Mostrar' }, HOME.map(([id, label]) => h('button', { type: 'button', 'data-f': id, 'aria-pressed': id === filter, onclick: () => { filter = id === filter ? 'todo' : id; apply(); scrollTo(0, 0); } }, label)));

  const quickItem = (item, props) => {
    const tag = props.href ? 'a' : 'button';
    return h(tag, { type: tag === 'button' ? 'button' : null, ...props }, art(item), h('span', { class: 't1' }, item.title || item.name));
  };
  const paintQuick = () => {
    const items = [];
    if (store.favs.length) items.push(quickItem(LIKED, { href: '#/favoritas' }));
    for (const l of store.lists.slice(0, 2)) items.push(quickItem({ ...(l.tracks[0] ?? {}), title: l.name }, { href: link('lista', l.id) }));
    for (const t of store.history.slice(0, 8 - items.length)) {
      const b = quickItem(t, { 'data-tid': t.id, onclick: () => (player.state.track?.id === t.id && player.state.status !== 'error' ? player.toggle() : player.playFrom([t])) });
      b.append(h('span', { class: 'eq', 'aria-hidden': 'true' }, h('u'), h('u'), h('u')));
      items.push(b);
    }
    for (const g of GENRES) { if (items.length >= 8 || (items.length >= 6 && items.length % 2 === 0)) break; items.push(quickItem(g, { href: link('genero', g.ref) })); }
    quick.replaceChildren(...items);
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
    quick.hidden = hello.hidden = filter !== 'todo';
    el.classList.toggle('only', filter === 'directo');
  }

  const el = h('div', { class: 'view' }, h('header', { class: 'top' }, h('a', { href: '#/ajustes', 'aria-label': 'Ajustes' }, logo()), chips), updateCard(), hello, quick, rows);
  let country = store.settings.country;
  store.on('change', (e) => { if (e.detail === 'settings' && store.settings.country !== country) { country = store.settings.country; paintRadios(); } });
  el.onshow = () => {
    const hour = new Date().getHours();
    hello.textContent = hour < 6 || hour > 20 ? 'Buenas noches' : hour < 13 ? 'Buenos días' : 'Buenas tardes';
    paintQuick();
    markPlaying(el);
  };
  paintRadios();
  return el;
}

// ---------- Buscar ----------
const FILTERS = [['todo', 'Todo'], ['canciones', 'Canciones'], ['discos', 'Discos y conciertos'], ['radios', 'Radios'], ['youtube', 'YouTube']];
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const outside = (q) => h('section', null, h('h2', null, 'Buscar fuera de Onda'),
  h('div', { class: 'btns' }, [['YouTube', 'https://www.youtube.com/results?search_query='], ['Spotify', 'https://open.spotify.com/search/'], ['SoundCloud', 'https://soundcloud.com/search?q=']]
    .map(([name, base]) => h('a', { class: 'btn', href: base + encodeURIComponent(q), target: '_blank', rel: 'noopener' }, name, icon('out')))),
  h('p', { class: 'note' }, 'Se abren en su propia app, con sus reglas y sus anuncios.'));

export function search(initial = '') {
  let filter = 'todo';
  let query = '';
  let run = 0;
  let typing;
  const input = h('input', { type: 'search', placeholder: '¿Qué quieres escuchar?', 'aria-label': 'Buscar', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar', hidden: true }, FILTERS.map(([id, label]) => h('button', { type: 'button', 'aria-pressed': id === filter, 'data-f': id, onclick: () => { filter = id; for (const c of chips.children) c.setAttribute('aria-pressed', c.dataset.f === id); go(); } }, label)));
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
      box.append(account.can ? googleSignIn(go) : h('p', { class: 'note' }, 'Búscalo en YouTube y pega aquí el enlace del vídeo.'));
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
  function topResult(q, tracks, artists) {
    const same = artists.find((a) => fold(a.name) === fold(q));
    const t = tracks[0];
    if (same) return h('div', { class: 'topres' }, h('div', { class: 'grow' }, h('a', { href: link('artista', same.ref) }, art(same, 'round'), h('span', { class: 'grow' }, h('span', { class: 't1' }, same.name), h('span', { class: 't2' }, 'Artista')))));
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
      const tracks = audius.search(q, all ? 12 : 50);
      if (all) {
        const top = h('div');
        out.push(top);
        const artists = audius.searchArtists(q).catch(() => []);
        Promise.all([tracks.catch(() => []), artists]).then(([t, a]) => { if (mine === run) { top.replaceChildren(topResult(q, t, a)); markPlaying(top); } });
        const people = h('div');
        artists.then((a) => { if (mine === run && a.length) people.replaceChildren(h('section', null, h('h2', null, 'Artistas'), shelf(a))); });
        const g = group('Canciones', () => tracks, (t) => (t.length ? h('ul', { class: 'tracks' }, t.slice(0, 5).map((x, index) => trackRow(x, { list: t, index, from }))) : none('canciones libres')));
        out.push(mineBox, g.el, people);
        counts.push(g.done.then((t) => t?.length ?? 0));
      } else out.push(mineBox, group('Canciones', () => tracks, (t) => (t.length ? trackList(t, { from }) : none('canciones libres'))).el);
    }
    if (all || filter === 'discos') {
      out.push(group('Discos y conciertos', async () => {
        const [a, b] = await Promise.allSettled([archive.search(q, all ? 12 : 40), audius.searchAlbums(q, all ? 6 : 25)]);
        if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
        return [...(a.value ?? []), ...(b.value ?? [])];
      }, (d) => (d.length ? shelf(d, all ? '' : 'grid') : none('discos')), { wait: 4, waitCls: 'shelf' }).el);
    }
    if (all || filter === 'radios') out.push(group('Radios', () => radio.search(q, all ? 4 : 40), (r) => (r.length ? trackList(r) : none('emisoras')), { wait: 3 }).el);
    if (all || filter === 'youtube') out.push(youtubeGroup(q, Promise.all(counts).then((n) => n.reduce((x, y) => x + y, 0)), mine));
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
 * { title, item, tracks, lines, actions, photo, empty, extra, grip, foot, onList }
 */
function page(key, load, describe, { wait = 8 } = {}) {
  const name = h('span', { class: 'name' });
  const bar = h('header', { class: 'bar' }, iconButton('back', 'Volver', () => history.back()), name);
  const body = h('div', { class: 'fill-box' });
  const el = h('div', { class: 'view page' }, bar, body);
  let watcher;

  function render(d) {
    const x = describe(d);
    const from = { key, name: x.title };
    name.textContent = x.title;
    document.title = `${x.title} · Onda`;
    el.style.setProperty('--tint', x.item.cover?.h != null ? tone(x.item.cover.h, 0.5) : ownTint(x.item));
    if (!x.item.cover) tintOf(x.item).then((c) => el.style.setProperty('--tint', c));
    const heading = h('h1', null, x.title);
    // La barra de arriba se rellena cuando el título sale de la pantalla.
    watcher?.disconnect();
    watcher = new IntersectionObserver(([e]) => bar.classList.toggle('solid', !e.isIntersecting && e.boundingClientRect.top < 80), { rootMargin: '-64px 0px 0px' });
    watcher.observe(heading);
    const ul = x.tracks.length ? trackList(x.tracks, { from, extra: x.extra, grip: x.grip, source: x.source }) : null;
    if (ul && x.grip) sortable(ul, x.onMove);
    return [
      x.photo ? h('div', { class: 'photo' }, art(x.item, '', { large: true }), heading) : h('div', { class: 'hero' }, art(x.item, '', { large: true })),
      x.photo ? '' : heading,
      h('div', { class: 'meta' }, x.lines.filter(Boolean).map((l) => (typeof l === 'string' ? h('span', null, l) : l))),
      h('div', { class: 'actions' }, x.actions ?? '', x.tracks.length > 1 ? iconButton('shuffle', 'Reproducir en aleatorio', () => player.playShuffled(x.tracks, from), { class: 'shuffle' }) : ''),
      x.tracks.length ? playButton(x.tracks, from) : '',
      ul ?? x.empty,
      x.foot ? h('section', null, h('h2', null, 'Sobre el artista'), h('p', { class: 'note' }, x.foot)) : '',
    ];
  }
  el.reload = (quiet) => {
    if (quiet) { body.replaceChildren(...render(load()).filter(Boolean)); markPlaying(body); } else fill(body, load, render, { wait });
  };
  el.reload(false);
  return el;
}

const saveAsList = (title, tracks) => iconButton('addlist', 'Guardar como lista', () => { store.createList(title, tracks); toast('Guardado en tu biblioteca'); });
const openIn = (url, where) => (url ? h('a', { class: 'ico', href: url, target: '_blank', rel: 'noopener', 'aria-label': `Abrir en ${where}`, title: `Abrir en ${where}` }, icon('out')) : '');
const artistLink = (d) => (d.artistRef ? h('a', { href: link('artista', d.artistRef) }, d.artist) : d.artist);

export const disc = (id) => page(`disco/${id}`, () => archive.item(id), (d) => ({
  title: d.title, item: d, tracks: d.tracks,
  lines: [d.artist && h('b', null, d.artist), [d.note, d.year].filter(Boolean).join(' · '), [songs(d.tracks.length), total(d.tracks)].filter(Boolean).join(', ')],
  actions: [d.tracks.length ? saveAsList(d.title, d.tracks) : '', openIn(d.link, 'Internet Archive')],
  empty: empty('No se puede escuchar aquí', 'Internet Archive no deja escuchar este disco fuera de su web.'),
}));

export const album = (id) => page(`album/${id}`, () => audius.album(id), (d) => ({
  title: d.title, item: d, tracks: d.tracks,
  lines: [artistLink(d), [d.note, songs(d.tracks.length), total(d.tracks)].filter(Boolean).join(' · ')],
  actions: [d.tracks.length ? saveAsList(d.title, d.tracks) : '', openIn(d.link, 'Audius')],
  empty: empty('Nada que escuchar', 'Ninguna de estas canciones se puede oír gratis.'),
}));

export const artist = (id) => page(`artista/${id}`, () => audius.artist(id), (d) => ({
  title: d.name, item: d, tracks: d.tracks, photo: !!d.art, foot: d.bio,
  lines: [`${songs(d.tracks.length)} en Audius`],
  actions: [d.tracks.length ? saveAsList(d.name, d.tracks) : '', openIn(d.link, 'Audius')],
  empty: empty('Nada que escuchar', 'Ninguna de sus canciones se puede oír gratis.'),
}));

export const genre = (id = '') => {
  const g = findGenre(id);
  return page(`genero/${g.ref}`, () => audius.trending(g.ref, 60), (tracks) => ({
    title: g.title, item: g, tracks, lines: ['Lo más escuchado de la semana en Audius', [songs(tracks.length), total(tracks)].filter(Boolean).join(', ')],
    actions: tracks.length ? saveAsList(g.title, tracks) : '',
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
  title: LIKED.title, item: LIKED, tracks, source: true, lines: [[songs(tracks.length), total(tracks)].filter(Boolean).join(', ')],
  empty: empty('Aún no hay favoritas', 'Toca el corazón de una canción y la tendrás aquí.'),
}));

export const stations = () => livePage('emisoras', 'favs', () => store.favs.filter((t) => t.live), (tracks) => ({
  title: 'Tus emisoras', item: { title: 'Tus emisoras', cover: { iconName: 'radio', h: 158 } }, tracks, lines: [count(tracks.length, 'emisora', 'emisoras')],
  empty: empty('Aún no hay emisoras', 'Toca el corazón mientras suena una radio y la tendrás aquí.'),
}));

export const recent = () => livePage('historial', 'history', () => store.history, (tracks) => ({
  title: 'Escuchado hace poco', item: { title: 'Historial', cover: { iconName: 'clock', h: 208 } }, tracks, source: true, lines: [songs(tracks.length)],
  actions: tracks.length ? iconButton('trash', 'Borrar historial', () => store.clearHistory()) : '',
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
      lines: [[songs(l.tracks.length), total(l.tracks)].filter(Boolean).join(', '), missing(l.tracks)],
      actions: [
        l.yt ? h('a', { class: 'ico', href: link('importar', `https://www.youtube.com/playlist?list=${l.yt}`), 'aria-label': 'Traer lo nuevo de YouTube', title: 'Traer lo nuevo de YouTube' }, icon('refresh')) : '',
        l.tracks.length > 1 ? iconButton('sort', 'Ordenar', () => { sorting = !sorting; el.reload(true); }, { 'aria-pressed': sorting, class: sorting ? 'on' : '' }) : '',
        iconButton('pencil', 'Cambiar nombre', () => askName('Cambiar nombre', l.name, (n) => store.renameList(id, n))),
        iconButton('trash', 'Borrar lista', () => { const undo = store.deleteList(id); history.back(); toast(`Lista «${l.name}» borrada`, { label: 'Deshacer', run: undo }); }),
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

// ---------- Biblioteca ----------
export function library() {
  const body = h('ul', { class: 'lib' });
  const create = () => askName('Lista nueva', '', (n) => { location.hash = link('lista', store.createList(n).id); });
  const entry = (item, href, title, sub) => h('li', { class: 'track' }, h('a', { class: 'track-main', href }, art(item), h('span', { class: 'track-txt' }, h('span', { class: 't1' }, title), h('span', { class: 't2' }, sub))));
  const mine = h('span', null, 'Los archivos de tu móvil');
  const paint = () => {
    const live = store.favs.filter((t) => t.live).length;
    body.replaceChildren(
      entry(LIKED, '#/favoritas', LIKED.title, songs(store.favs.length - live)),
      entry({ cover: { iconName: 'file', h: 28 } }, '#/mp3', 'Mis MP3', mine),
      live ? entry({ cover: { iconName: 'radio', h: 158 } }, '#/emisoras', 'Tus emisoras', count(live, 'emisora', 'emisoras')) : '',
      entry({ cover: { iconName: 'clock', h: 208 } }, '#/historial', 'Escuchado hace poco', songs(store.history.length)),
      ...store.lists.map((l) => entry(l.tracks[0] ?? { title: l.name }, link('lista', l.id), l.name, `Lista · ${songs(l.tracks.length)}`)));
  };
  paint();
  local.all().then((t) => { if (t.length) mine.textContent = songs(t.length); }).catch(() => {});
  const el = h('div', { class: 'view' },
    h('header', { class: 'top' }, h('a', { href: '#/ajustes', 'aria-label': 'Ajustes' }, logo()), h('h1', { class: 'grow' }, 'Tu biblioteca'), iconButton('plus', 'Añadir una lista', () => sheet('Añadir una lista', (close) => h('ul', { class: 'menu' },
      h('li', null, h('button', { type: 'button', onclick: () => { close(); create(); } }, icon('plus'), 'Lista nueva')),
      h('li', null, h('a', { href: '#/importar', onclick: close }, icon('import'), 'Importar de YouTube o Spotify')))))),
    body, h('div', { class: 'btns', style: 'justify-content:center' },
      store.lists.length ? '' : h('button', { type: 'button', class: 'btn solid', onclick: create }, 'Crear tu primera lista'),
      h('a', { class: 'btn', href: '#/importar' }, icon('import'), 'Importar listas')));
  el.onhide = store.on('change', paint);
  return el;
}

// ---------- Ajustes ----------
const ACCENTS = [['coral', 'Coral'], ['lima', 'Lima'], ['menta', 'Menta'], ['cielo', 'Cielo'], ['lila', 'Lila'], ['rosa', 'Rosa']];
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
    try { const r = store.importData(await importer.files[0].text()); toast(`Copia recuperada: ${count(r.lists, 'lista nueva', 'listas nuevas')} y ${count(r.favs, 'favorita', 'favoritas')}`); } catch (e) { toast(e.message); }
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
    h('section', null, h('h2', null, 'Copia de seguridad'), h('p', null, 'Guarda tus favoritas, listas e historial en un archivo. Los MP3 no se incluyen.'),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: exportNow }, 'Guardar copia'), h('button', { type: 'button', class: 'btn', onclick: () => importer.click() }, 'Recuperar copia'), importer)),
    h('section', null, h('h2', null, 'De dónde sale la música'), h('ul', null,
      h('li', null, out('https://audius.co', 'Audius'), ': canciones publicadas por sus artistas.'),
      h('li', null, out('https://archive.org/details/etree', 'Internet Archive'), ': conciertos con permiso de los grupos y discos de sellos de internet.'),
      h('li', null, out('https://www.radio-browser.info', 'Radio Browser'), ': directorio abierto de emisoras.'))));
}

/** En la app se entra con Google. En la web queda la clave, para quien la quiera. */
function youtubeSettings(key, keyForm, out) {
  const box = h('div');
  const paint = () => box.replaceChildren(...(account.on
    ? [h('p', null, 'Estás dentro con tu cuenta de Google. Onda puede ver tus listas y buscar vídeos, nada más.'),
      h('div', { class: 'btns' }, h('a', { class: 'btn', href: '#/importar' }, icon('import'), 'Importar mis listas'), h('button', { type: 'button', class: 'btn', onclick: async () => { await account.signOut(); toast('Has salido de tu cuenta'); paint(); } }, 'Salir'))]
    : account.can ? [h('p', null, 'Entra para importar tus listas y buscar en YouTube.'), googleSignIn(paint)]
      : [h('p', null, 'Para traer un vídeo o una lista, pega su enlace en Buscar. En la app Android también puedes entrar con tu cuenta de Google.')]));
  paint();
  return h('section', null, h('h2', { class: 'with-logo' }, ytLogo(), 'YouTube'), box,
    h('p', { class: 'note' }, 'Los vídeos suenan en el reproductor de YouTube, con sus anuncios y con la pantalla encendida.'),
    account.can ? '' : h('details', null, h('summary', null, 'Avanzado: buscar con una clave de API'), h('ol', null,
      h('li', null, 'Entra en ', out('https://console.cloud.google.com/projectcreate', 'Google Cloud'), ' con tu cuenta y crea un proyecto.'),
      h('li', null, 'Activa la ', out('https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'YouTube Data API v3'), '.'),
      h('li', null, 'En ', out('https://console.cloud.google.com/apis/credentials', 'Credenciales'), ', crea una clave de API.'),
      h('li', null, 'Restríngela a YouTube Data API v3 y a esta web: ', h('code', null, `${location.origin}/*`))),
    h('label', { for: 'ytkey' }, 'Clave de API'), keyForm,
    h('p', { class: 'note' }, 'Se guarda solo en este dispositivo.')),
    h('p', { class: 'note' }, out('https://www.youtube.com/t/terms', 'Condiciones de YouTube'), ' · ', out('https://policies.google.com/privacy', 'Privacidad de Google'), ' · ', out(new URL('privacidad.html', document.baseURI).href, 'Privacidad de Onda')));
}
