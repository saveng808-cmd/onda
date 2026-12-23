// Las pantallas. Cada función devuelve un elemento que se va rellenando solo.
import { h, icon, iconButton, art, toast, askName, sortable, ytLogo, clock } from './dom.js';
import { trackList, trackRow, strip, markPlaying } from './rows.js';
import { player } from '../core/player.js';
import { store } from '../core/store.js';
import { yt } from '../core/yt.js';
import { audius } from '../sources/audius.js';
import { archive } from '../sources/archive.js';
import { radio } from '../sources/radio.js';
import { local } from '../sources/local.js';
import { youtube, videoId } from '../sources/youtube.js';

const count = (n, one, many) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
const countryName = (code) => { try { return new Intl.DisplayNames('es', { type: 'region' }).of(code); } catch { return code; } };

const skeleton = (n, cls = 'tracks') => h('div', { class: `wait ${cls}`, 'aria-label': 'Cargando' }, Array.from({ length: n }, () => h('i')));

/** Carga algo y lo pinta en `box`, con su espera y su error con reintento. */
async function fill(box, load, render, { wait = 6, waitCls } = {}) {
  const mine = (box.job = {});
  box.replaceChildren(skeleton(wait, waitCls));
  try {
    const data = await load();
    if (box.job !== mine) return null;
    box.replaceChildren(...[render(data)].flat());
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

function shelf(title, load, { more } = {}) {
  const box = h('div');
  fill(box, load, (items) => (items.length ? strip(items) : h('p', { class: 'note' }, 'No hay nada que mostrar.')), { wait: 4, waitCls: 'strip' });
  return h('section', null, h('div', { class: 'row-head' }, h('h2', null, title), more ?? ''), box);
}

const playButtons = (tracks) => h('div', { class: 'keys' },
  h('button', { type: 'button', class: 'key main', disabled: !tracks.length, onclick: () => player.playFrom(tracks, 0) }, icon('play'), 'Reproducir'),
  h('button', { type: 'button', class: 'key', disabled: !tracks.length, onclick: () => player.playShuffled(tracks) }, icon('shuffle'), 'Mezclar'));

// ---------- Inicio ----------
const GENRES = [
  ['', 'Todo'], ['Electronic', 'Electrónica'], ['Hip-Hop/Rap', 'Hip-hop'], ['House', 'House'], ['Techno', 'Techno'], ['Latin', 'Latina'], ['Pop', 'Pop'],
  ['Rock', 'Rock'], ['Lo-Fi', 'Lo-fi'], ['R&B/Soul', 'R&B y soul'], ['Drum & Bass', 'Drum & bass'], ['Dubstep', 'Dubstep'], ['Trap', 'Trap'], ['Ambient', 'Ambient'],
  ['Jazz', 'Jazz'], ['Reggae', 'Reggae'], ['Metal', 'Metal'], ['Folk', 'Folk'], ['Classical', 'Clásica'], ['Alternative', 'Alternativa'],
];

function genreDial(onPick) {
  let current = Math.max(0, GENRES.findIndex(([id]) => id === (store.settings.genre ?? '')));
  const items = GENRES.map(([, label], i) => h('button', { type: 'button', onclick: () => center(i, true) }, label));
  const band = h('div', { class: 'band' }, items);
  const scroller = h('div', { class: 'tuner-scroll' }, band);
  const mark = () => items.forEach((b, i) => { b.classList.toggle('on', i === current); b.setAttribute('aria-pressed', i === current); });
  const center = (i, smooth) => scroller.scrollTo({ left: i * items[0].offsetWidth, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
  let timer;
  scroller.addEventListener('scroll', () => {
    if (!items[0].offsetWidth) return;
    const i = Math.min(Math.max(Math.round(scroller.scrollLeft / items[0].offsetWidth), 0), GENRES.length - 1);
    clearTimeout(timer);
    timer = setTimeout(() => { if (i !== current) { current = i; mark(); store.set('genre', GENRES[i][0]); onPick(GENRES[i]); } }, 180);
  }, { passive: true });
  mark();
  return { el: h('div', { class: 'tuner glass', role: 'group', 'aria-label': 'Género' }, scroller, h('i', { class: 'needle' })), place: () => center(current, false), pick: GENRES[current] };
}

export function home() {
  const title = h('h2');
  const box = h('div', { class: 'genre-box' });
  const show = ([id, label]) => {
    title.textContent = id ? `${label}: lo más escuchado esta semana` : 'Lo más escuchado esta semana';
    fill(box, () => audius.trending(id), (tracks) => {
      if (!tracks.length) return h('p', { class: 'note' }, 'Esta semana no hay nada en este género.');
      const list = h('div', null, trackList(tracks.slice(0, 6)));
      // Aunque se vean seis, al reproducir se sigue con las demás.
      list.replaceChildren(h('ul', { class: 'tracks' }, tracks.slice(0, 6).map((t, index) => trackRow(t, { list: tracks, index, plain: true }))));
      const more = h('button', { type: 'button', class: 'key wide', onclick: () => { list.replaceChildren(trackList(tracks, { plain: true })); more.remove(); markPlaying(list); } }, `Ver las ${tracks.length}`);
      return [list, tracks.length > 6 ? more : ''];
    });
  };
  const dial = genreDial(show);
  const recent = h('div');
  const paintRecent = () => recent.replaceChildren(store.history.length ? h('section', null, h('div', { class: 'row-head' }, h('h2', null, 'Seguir escuchando'), h('a', { class: 'link', href: '#/biblioteca/historial' }, 'Historial')), strip(store.history.slice(0, 12))) : '');
  const radios = h('div');
  const paintRadios = () => radios.replaceChildren(shelf(`Radios de ${countryName(store.settings.country)}`, () => radio.top(store.settings.country)));

  const el = h('div', { class: 'view' },
    h('header', { class: 'top' }, h('h1', { class: 'brand' }, 'Onda'), h('a', { class: 'ico', href: '#/ajustes', 'aria-label': 'Ajustes' }, icon('gear'))),
    dial.el, h('section', null, h('div', { class: 'row-head' }, title), box), recent, radios,
    shelf('Conciertos grabados en directo', () => archive.concerts()),
    shelf('Discos de sellos independientes', () => archive.labels()));

  let country = store.settings.country;
  store.on('change', (e) => { if (e.detail === 'settings' && store.settings.country !== country) { country = store.settings.country; paintRadios(); } });
  el.onshow = () => { dial.place(); paintRecent(); markPlaying(el); };
  show(dial.pick);
  paintRadios();
  return el;
}

// ---------- Buscar ----------
const FILTERS = [['todo', 'Todo'], ['canciones', 'Canciones'], ['discos', 'Discos y conciertos'], ['radios', 'Radios'], ['youtube', 'YouTube']];

const outside = (q) => h('section', { class: 'outside' }, h('h2', null, 'Buscar fuera de Onda'),
  h('p', { class: 'note' }, 'Se abre en cada app, con sus propias reglas y anuncios.'),
  h('div', { class: 'keys' }, [['YouTube', 'https://www.youtube.com/results?search_query='], ['Spotify', 'https://open.spotify.com/search/'], ['SoundCloud', 'https://soundcloud.com/search?q=']]
    .map(([name, base]) => h('a', { class: 'key', href: base + encodeURIComponent(q), target: '_blank', rel: 'noopener' }, name, icon('out')))));

export function search() {
  let filter = 'todo';
  let query = '';
  let run = 0;
  const input = h('input', { type: 'search', placeholder: 'Canción, artista, disco o emisora', 'aria-label': 'Buscar', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar' }, FILTERS.map(([id, label]) => h('button', { type: 'button', 'aria-pressed': id === filter, 'data-f': id, onclick: () => { filter = id; paintChips(); if (query) go(); } }, label)));
  const paintChips = () => { for (const c of chips.children) c.setAttribute('aria-pressed', c.dataset.f === filter); };
  const results = h('div', { class: 'results' });

  const idle = () => {
    run++;
    results.replaceChildren(store.searches.length ? h('section', null,
      h('div', { class: 'row-head' }, h('h2', null, 'Búsquedas recientes'), h('button', { type: 'button', class: 'link', onclick: () => { store.clearSearches(); idle(); } }, 'Borrar')),
      h('ul', { class: 'menu' }, store.searches.map((s) => h('li', null, h('button', { type: 'button', onclick: () => { input.value = s; submit(); } }, icon('search'), s)))))
      : h('p', { class: 'empty' }, 'Busca en Audius, Internet Archive, 70.000 radios y tus MP3 a la vez. También puedes pegar un enlace de YouTube.'));
  };

  const group = (title, load, render, opts) => {
    const box = h('div');
    const el = h('section', null, h('h2', null, title), box);
    const done = fill(box, load, render, opts);
    return { el, done };
  };

  function youtubeGroup(q, freeSongs, mine) {
    const box = h('div');
    const el = h('section', null, h('h2', { class: 'with-logo' }, ytLogo(), 'YouTube'), box);
    const ask = () => fill(box, friendly(() => youtube.search(q)), (t) => (t.length ? trackList(t) : h('p', { class: 'note' }, 'YouTube no encuentra nada.')));
    if (!youtube.ready) {
      box.append(h('p', { class: 'note' }, 'Para buscar aquí en YouTube hace falta una clave gratuita de Google. ', h('a', { class: 'link', href: '#/ajustes' }, 'Ponerla en Ajustes')));
      return el;
    }
    yt.preload();
    if (filter === 'youtube') ask();
    else {
      box.append(h('p', { class: 'note' }, 'Buscando antes en las fuentes sin anuncios…'));
      freeSongs.then((n) => {
        if (mine !== run) return;
        if (!n) ask();
        else box.replaceChildren(h('button', { type: 'button', class: 'key wide', onclick: ask }, `Buscar «${q}» en YouTube`));
      });
    }
    return el;
  }

  async function go() {
    const q = query;
    const mine = ++run;
    const link = videoId(q);
    if (link) {
      yt.preload();
      const g = group('Enlace de YouTube', friendly(async () => [await youtube.fromLink(link)]), (t) => trackList(t), { wait: 1 });
      return results.replaceChildren(g.el);
    }
    const all = filter === 'todo';
    const cut = all ? 5 : 50;
    const none = (what) => h('p', { class: 'note' }, `Sin ${what} para «${q}».`);
    const out = [];
    const counts = [];

    if (all || filter === 'canciones') {
      const mineBox = h('div');
      out.push(mineBox);
      counts.push(local.search(q).then((t) => { if (mine === run && t.length) { mineBox.replaceChildren(h('section', null, h('h2', null, 'Mis MP3'), trackList(t.slice(0, cut), { plain: true }))); markPlaying(mineBox); } return t.length; }).catch(() => 0));
      const g = group('Canciones', () => audius.search(q, all ? 10 : 50), (t) => (t.length ? trackList(t.slice(0, cut)) : none('canciones libres')));
      out.push(g.el);
      counts.push(g.done.then((t) => t?.length ?? 0));
    }
    if (all) {
      const box = h('div');
      out.push(box);
      audius.searchArtists(q).then((a) => { if (mine === run && a.length) box.replaceChildren(h('section', null, h('h2', null, 'Artistas'), strip(a, 'people'))); }).catch(() => {});
    }
    if (all || filter === 'discos') {
      out.push(group('Discos y conciertos', async () => {
        const [a, b] = await Promise.allSettled([archive.search(q, all ? 12 : 40), audius.searchAlbums(q, all ? 6 : 25)]);
        if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
        return [...(a.value ?? []), ...(b.value ?? [])];
      }, (d) => (d.length ? strip(d, all ? '' : 'grid') : none('discos')), { wait: 4, waitCls: 'strip' }).el);
    }
    if (all || filter === 'radios') out.push(group('Radios', () => radio.search(q, all ? 5 : 40), (r) => (r.length ? trackList(r, { plain: true }) : none('emisoras')), { wait: 3 }).el);
    if (all || filter === 'youtube') out.push(youtubeGroup(q, Promise.all(counts).then((n) => n.reduce((a, b) => a + b, 0)), mine));
    out.push(outside(q));
    results.replaceChildren(...out);
  }

  function submit() {
    const q = input.value.trim();
    clearTimeout(typing);
    if (!q) { query = ''; return idle(); }
    if (q.length < 2) return;
    if (q !== query) { query = q; go(); }
  }
  let typing;
  input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(submit, 550); });
  const keep = () => { if (query.length > 2 && !videoId(query)) store.addSearch(query); };
  input.addEventListener('change', keep);
  results.addEventListener('click', keep);

  idle();
  const el = h('div', { class: 'view' },
    h('form', { class: 'searchbar', role: 'search', onsubmit: (e) => { e.preventDefault(); submit(); keep(); input.blur(); } }, icon('search'), input), chips, results);
  el.onshow = () => { if (!query) idle(); markPlaying(el); };
  return el;
}

// ---------- Fichas de disco, álbum y artista ----------
function page(load, describe) {
  const el = h('div', { class: 'view' });
  const body = h('div');
  el.append(h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back())), body);
  fill(body, load, (d) => {
    const x = describe(d);
    document.title = `${x.title} · Onda`;
    return [
      h('div', { class: 'hero' }, art({ ...d, title: x.title }, x.round ? 'round' : ''), h('div', null, h('h1', null, x.title), h('p', null, x.lines.filter(Boolean).map((l) => h('span', null, l))))),
      playButtons(d.tracks),
      h('div', { class: 'keys' },
        d.tracks.length ? h('button', { type: 'button', class: 'key', onclick: () => { store.createList(x.title, d.tracks); toast(`Guardado en tus listas: ${x.title}`); } }, icon('addlist'), 'Guardar como lista') : '',
        d.link ? h('a', { class: 'key', href: d.link, target: '_blank', rel: 'noopener' }, icon('out'), x.where) : ''),
      d.tracks.length ? trackList(d.tracks, { plain: true, numbers: x.numbers }) : h('p', { class: 'empty' }, x.nothing),
      x.foot ? h('p', { class: 'note' }, x.foot) : '',
    ];
  }, { wait: 8 });
  return el;
}

const total = (tracks) => { const s = tracks.reduce((a, t) => a + t.dur, 0); return s ? clock(s) : ''; };

export const disc = (id) => page(() => archive.item(id), (d) => ({
  title: d.title, numbers: true, where: 'Internet Archive',
  lines: [d.artist, [d.note, d.year].filter(Boolean).join(' · '), [count(d.tracks.length, 'canción', 'canciones'), total(d.tracks)].filter(Boolean).join(' · ')],
  nothing: 'Internet Archive no deja escuchar este disco fuera de su web.',
}));

export const album = (id) => page(() => audius.album(id), (d) => ({
  title: d.title, numbers: true, where: 'Audius',
  lines: [d.artistRef ? h('a', { href: `#/artista/${encodeURIComponent(d.artistRef)}` }, d.artist) : d.artist, [d.note, count(d.tracks.length, 'canción', 'canciones'), total(d.tracks)].filter(Boolean).join(' · ')],
  nothing: 'No hay canciones que se puedan escuchar gratis.',
}));

export const artist = (id) => page(() => audius.artist(id), (d) => ({
  title: d.name, round: true, where: 'Audius', lines: [count(d.tracks.length, 'canción', 'canciones')],
  nothing: 'No hay canciones que se puedan escuchar gratis.', foot: d.bio,
}));

// ---------- Biblioteca ----------
const TABS = [['favoritas', 'Favoritas'], ['listas', 'Listas'], ['mp3', 'Mis MP3'], ['historial', 'Historial']];

export function library(tab = 'favoritas') {
  if (!TABS.some(([id]) => id === tab)) tab = 'favoritas';
  const body = h('div');
  const el = h('div', { class: 'view' },
    h('header', { class: 'top' }, h('h1', null, 'Biblioteca'), h('a', { class: 'ico', href: '#/ajustes', 'aria-label': 'Ajustes' }, icon('gear'))),
    h('nav', { class: 'chips', 'aria-label': 'Biblioteca' }, TABS.map(([id, label]) => h('a', { href: `#/biblioteca/${id}`, 'aria-current': id === tab ? 'page' : null }, label))), body);
  const paint = { favoritas: paintFavs, listas: paintLists, mp3: paintLocal, historial: paintHistory }[tab];
  const watch = { favoritas: 'favs', listas: 'lists', historial: 'history' }[tab];
  paint(body);
  el.onhide = store.on('change', (e) => { if (e.detail === watch) { paint(body); markPlaying(body); } });
  el.onshow = () => markPlaying(el);
  return el;
}

function paintFavs(box) {
  const songs = store.favs.filter((t) => !t.live);
  const stations = store.favs.filter((t) => t.live);
  if (!store.favs.length) return box.replaceChildren(h('p', { class: 'empty' }, 'Toca el corazón en una canción o emisora y la tendrás aquí.'));
  box.replaceChildren(...[
    stations.length && h('section', null, h('h2', null, 'Emisoras'), strip(stations)),
    songs.length && h('section', null, stations.length ? h('h2', null, 'Canciones') : '', playButtons(songs), trackList(songs)),
  ].filter(Boolean));
}

function paintLists(box) {
  box.replaceChildren(
    h('div', { class: 'keys' }, h('button', { type: 'button', class: 'key main', onclick: () => askName('Lista nueva', '', (n) => { location.hash = `#/lista/${store.createList(n).id}`; }) }, icon('plus'), 'Lista nueva')),
    store.lists.length ? h('ul', { class: 'tracks' }, store.lists.map((l) => h('li', { class: 'track' }, h('a', { class: 'track-main', href: `#/lista/${l.id}` }, art(l.tracks[0] ?? { title: l.name }), h('span', { class: 'track-txt' }, h('span', { class: 't1' }, l.name), h('span', { class: 't2' }, count(l.tracks.length, 'canción', 'canciones'))))))) : h('p', { class: 'empty' }, 'Junta en una lista canciones de cualquier fuente.'));
}

function paintHistory(box) {
  if (!store.history.length) return box.replaceChildren(h('p', { class: 'empty' }, 'Lo que vayas escuchando aparecerá aquí.'));
  box.replaceChildren(h('div', { class: 'keys' }, h('button', { type: 'button', class: 'key', onclick: () => store.clearHistory() }, icon('trash'), 'Borrar historial')), trackList(store.history));
}

function paintLocal(box) {
  const picker = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav', multiple: true, hidden: true });
  const label = h('span', null, 'Añadir archivos');
  const btn = h('button', { type: 'button', class: 'key main', onclick: () => picker.click() }, icon('plus'), label);
  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    if (!files.length) return;
    btn.disabled = true;
    try {
      const r = await local.add(files, (i, n) => { label.textContent = `Guardando ${i} de ${n}`; });
      toast([r.added && count(r.added, 'canción añadida', 'canciones añadidas'), r.repeated && count(r.repeated, 'ya estaba', 'ya estaban'), r.bad && count(r.bad, 'no se puede reproducir', 'no se pueden reproducir')].filter(Boolean).join(', '));
    } catch (e) {
      toast(e?.name === 'QuotaExceededError' ? 'No queda espacio en el dispositivo.' : 'No se han podido guardar los archivos.');
    }
    paintLocal(box);
  });
  const list = h('div');
  box.replaceChildren(h('div', { class: 'keys' }, btn, picker), list);
  fill(list, () => local.all(), (tracks) => {
    if (!tracks.length) return h('p', { class: 'empty' }, 'Añade los MP3 que tengas en el móvil. Se guardan dentro de Onda y suenan sin conexión.');
    const size = tracks.reduce((a, t) => a + (t.size || 0), 0) / 1048576;
    const del = (t) => ({ icon: 'trash', label: 'Borrar de Onda', run: async () => { await local.remove(t.ref); toast('Borrada de Onda. El archivo original no se toca.'); paintLocal(box); } });
    return [playButtons(tracks), h('p', { class: 'note' }, `${count(tracks.length, 'canción', 'canciones')} · ${size < 1 ? 'menos de 1' : size.toLocaleString('es', { maximumFractionDigits: 0 })} MB`),
      h('ul', { class: 'tracks' }, tracks.map((t, index) => trackRow(t, { list: tracks, index, plain: true, extra: [del(t)] })))];
  }, { wait: 3 });
}

export function list(id) {
  const el = h('div', { class: 'view' });
  let sorting = false;
  function paint() {
    const l = store.list(id);
    if (!l) { el.replaceChildren(h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back())), h('p', { class: 'empty' }, 'Esta lista ya no existe.')); return; }
    document.title = `${l.name} · Onda`;
    const remove = (t) => ({ icon: 'trash', label: 'Quitar de esta lista', run: () => store.removeFromList(id, t.id) });
    const ul = h('ul', { class: 'tracks' }, l.tracks.map((t, index) => trackRow(t, { list: l.tracks, index, grip: sorting, extra: [remove(t)] })));
    if (sorting) sortable(ul, (from, to) => store.moveInList(id, from, to));
    el.replaceChildren(
      h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back()), h('span', { class: 'grow' }),
        l.tracks.length > 1 ? iconButton('sort', 'Ordenar', () => { sorting = !sorting; paint(); }, { 'aria-pressed': sorting }) : '',
        iconButton('pencil', 'Cambiar nombre', () => askName('Cambiar nombre', l.name, (n) => store.renameList(id, n))),
        iconButton('trash', 'Borrar lista', () => { const undo = store.deleteList(id); history.back(); toast(`Lista «${l.name}» borrada`, { label: 'Deshacer', run: undo }); })),
      h('div', { class: 'hero' }, art(l.tracks[0] ?? { title: l.name }), h('div', null, h('h1', null, l.name), h('p', null, h('span', null, [count(l.tracks.length, 'canción', 'canciones'), total(l.tracks)].filter(Boolean).join(' · '))))),
      playButtons(l.tracks),
      l.tracks.length ? ul : h('p', { class: 'empty' }, 'Lista vacía. Abre las opciones de una canción y elige «Añadir a una lista».'));
    markPlaying(el);
  }
  paint();
  el.onhide = store.on('change', (e) => e.detail === 'lists' && paint());
  return el;
}

// ---------- Ajustes ----------
const THEMES = [['auto', 'Como el móvil'], ['aluminio', 'Aluminio'], ['noche', 'Noche'], ['nogal', 'Nogal'], ['menta', 'Menta']];
const COUNTRIES = ['ES', 'AR', 'BO', 'BR', 'CL', 'CO', 'CR', 'CU', 'DE', 'DO', 'EC', 'FR', 'GB', 'GT', 'HN', 'IT', 'MX', 'NI', 'PA', 'PE', 'PR', 'PT', 'PY', 'SV', 'US', 'UY', 'VE'];

export function settings() {
  const themes = h('div', { class: 'themes', role: 'group', 'aria-label': 'Tema' }, THEMES.map(([id, label]) => h('button', {
    type: 'button', 'data-swatch': id, 'aria-pressed': store.settings.theme === id,
    onclick: (e) => { store.set('theme', id); window.applyTheme(id); for (const b of themes.children) b.setAttribute('aria-pressed', b === e.currentTarget); },
  }, h('i'), label)));

  const codes = [...new Set([store.settings.country, ...COUNTRIES])].map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const country = h('select', { id: 'country', onchange: () => store.set('country', country.value) }, codes.map(([c, n]) => h('option', { value: c, selected: c === store.settings.country }, n)));

  const key = h('input', { id: 'ytkey', type: 'password', value: store.settings.ytKey, autocomplete: 'off', spellcheck: 'false', placeholder: 'Pega aquí tu clave' });
  const keyForm = h('form', { class: 'inline', onsubmit: async (e) => {
    e.preventDefault();
    store.set('ytKey', key.value.trim());
    if (!key.value.trim()) return toast('Clave quitada');
    try { await youtube.search('música', 1); toast('Clave guardada: ya puedes buscar en YouTube'); } catch (err) { toast(err.message); }
  } }, key, h('button', { class: 'key' }, 'Guardar'));

  const importer = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    try { const r = store.importData(await importer.files[0].text()); toast(`Copia recuperada: ${count(r.lists, 'lista nueva', 'listas nuevas')} y ${count(r.favs, 'favorita', 'favoritas')}`); } catch (e) { toast(e.message); }
    importer.value = '';
  } });
  const exportNow = () => {
    const url = URL.createObjectURL(new Blob([store.exportData()], { type: 'application/json' }));
    h('a', { href: url, download: `onda-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

  return h('div', { class: 'view settings' },
    h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back()), h('h1', null, 'Ajustes')),
    h('section', null, h('h2', null, 'Tema'), themes),
    h('section', null, h('h2', null, h('label', { for: 'country' }, 'País de las radios')), country),
    h('section', null, h('h2', { class: 'with-logo' }, ytLogo(), 'YouTube'),
      h('p', null, 'Con una clave gratuita de Google puedes buscar en YouTube desde Onda. Los vídeos suenan en su reproductor, con sus anuncios y con la pantalla encendida.'),
      h('details', null, h('summary', null, 'Cómo conseguir la clave'), h('ol', null,
        h('li', null, 'Entra en ', out('https://console.cloud.google.com/projectcreate', 'Google Cloud'), ' con tu cuenta y crea un proyecto.'),
        h('li', null, 'Activa la ', out('https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'YouTube Data API v3'), '.'),
        h('li', null, 'En ', out('https://console.cloud.google.com/apis/credentials', 'Credenciales'), ', crea una clave de API.'),
        h('li', null, 'Restríngela a YouTube Data API v3 y a esta web: ', h('code', null, `${location.origin}/*`)))),
      h('label', { for: 'ytkey' }, 'Clave de API'), keyForm,
      h('p', { class: 'note' }, 'Se guarda solo en este dispositivo. Al usar YouTube aceptas sus ', out('https://www.youtube.com/t/terms', 'condiciones'), ' y la ', out('https://policies.google.com/privacy', 'política de privacidad de Google'), '.')),
    h('section', null, h('h2', null, 'Copia de seguridad'), h('p', null, 'Guarda tus favoritas, listas e historial en un archivo. Los MP3 no se incluyen.'),
      h('div', { class: 'keys' }, h('button', { type: 'button', class: 'key', onclick: exportNow }, 'Guardar copia'), h('button', { type: 'button', class: 'key', onclick: () => importer.click() }, 'Recuperar copia'), importer)),
    h('section', null, h('h2', null, 'De dónde sale la música'), h('ul', { class: 'credits' },
      h('li', null, out('https://audius.co', 'Audius'), ': canciones publicadas por sus artistas.'),
      h('li', null, out('https://archive.org/details/etree', 'Internet Archive'), ': conciertos con permiso de los grupos y discos de sellos de internet.'),
      h('li', null, out('https://www.radio-browser.info', 'Radio Browser'), ': directorio abierto de emisoras.'))));
}
