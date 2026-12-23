// Perfiles de artistas: junta en una página lo que tienen en cada plataforma.
// De YouTube y Audius se escucha aquí. Las demás no dejan mezclar su música con otras
// fuentes: van como botones que abren su perfil.
import { h, icon, iconButton, toast, sheet, askName, ytLogo, art } from './dom.js';
import { page, queueAll, saveAsList, openIn, facts, empty, songs } from './views.js';
import { link } from './rows.js';
import { pickProfile, pickSongs, pickVideo } from './connect.js';
import { store } from '../core/store.js';
import { native } from '../core/native.js';
import { listIds } from '../core/yt.js';
import { readLink, isSongs, PLATFORMS, FINDERS } from '../core/links.js';
import { audius } from '../sources/audius.js';
import { youtube } from '../sources/youtube.js';
import { artists, fold, cleanCatalog } from '../sources/artists.js';
import { profileTracks, isOld } from '../sources/profiles.js';

const DAY = 24 * 3600 * 1000;
const MAX = 600;
/** Tiene su YouTube enlazado, pero no la lista con todas sus canciones: nada o solo discos sueltos. */
const lacksSongs = (p) => p.links.some((l) => l.p === 'youtube') && !p.links.some((l) => isSongs(l) && !l.part);
const lastPart = (p) => (lacksSongs(p) ? p.links.filter(isSongs).at(-1)?.part : '');
const goTo = (id, replace) => { const to = link('perfil', id); if (replace) location.replace(to); else location.hash = to; };

// ---------- Página de un artista de Audius ----------
export function artist(ref) {
  const el = page(`artista/${ref}`, () => audius.artist(ref), (d) => ({
    title: d.name, item: d, tracks: d.tracks, photo: !!d.art, foot: d.bio, label: 'Artista', save: true,
    lines: [`${songs(d.tracks.length)} en Audius`],
    links: h('div', { class: 'links' }, h('button', { type: 'button', class: 'chip-link', onclick: () => {
      const p = store.createProfile(d.name, d.link ? [{ url: d.link, ref: d.ref }] : []);
      goTo(p.id, true);
      editProfile(p.id);
    } }, icon('plus'), 'Juntar su YouTube, Spotify, SoundCloud…')),
    menu: [queueAll(d.tracks), saveAsList(d.name, d.tracks), openIn(d.link, 'Audius')],
    empty: empty('Nada que escuchar', 'Ninguna de sus canciones se puede oír gratis.'),
  }));
  // Con perfil propio, esta página es la otra.
  el.onshow = () => { const p = store.profileOf(ref); if (p) goTo(p.id, true); };
  return el;
}

// ---------- Perfil con todas sus plataformas ----------
export function profile(id) {
  if (!store.profile(id)) return h('div', { class: 'view' }, h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back())), empty('Este perfil ya no existe', 'Puedes crearlo otra vez desde Crear.'));
  const el = page(`perfil/${id}`, async () => {
    const p = store.profile(id);
    const refs = p.links.filter((l) => l.ref);
    const free = (await Promise.all(refs.map((l) => audius.artist(l.ref).catch(() => null)))).filter(Boolean);
    return { p, free };
  }, ({ p, free }) => {
    const pending = isOld(p) && p.links.some((l) => l.channel || l.list || l.video);
    const open = free.flatMap((a) => a.tracks);
    const { songs: sung, videos, clips, rest } = profileTracks(p, open);
    const fromYt = (id, title, tracks, more) => ({ id, title: h('h2', { class: 'with-logo' }, ytLogo(), title), tracks, ...more });
    const groups = [
      fromYt('songs', 'Canciones', sung),
      fromYt('yt', sung.length ? 'Otros vídeos' : 'YouTube', videos),
      { id: 'audius', title: h('h2', null, 'Audius'), note: 'Suenan también con la pantalla apagada.', tracks: open },
      fromYt('clips', 'Videoclips', clips, { alone: true }),
      { id: 'rest', title: h('h2', null, 'El resto de su catálogo'), note: 'La primera vez eliges su vídeo en YouTube. Después se queda guardado.', tracks: rest, alone: true },
    ].filter((g) => g.tracks.length);
    const [cover] = [...sung, ...videos];
    const face = free.find((a) => a.art) ?? (cover && { art: cover.art, artBig: `https://i.ytimg.com/vi/${cover.ref}/maxresdefault.jpg` });
    const all = [...sung, ...videos, ...open];
    const total = all.length + rest.length;
    const find = native.panel && h('button', { type: 'button', class: 'chip-link', onclick: () => addSong(id) }, ytLogo(), 'Añadir una canción');
    const edit = () => editProfile(id);
    const lacks = lacksSongs(p);
    const bring = () => editProfile(id, { songs: true });
    const linked = p.links.filter((l) => !l.list && !l.video);
    return {
      title: p.name, item: { name: p.name, art: face?.art, art2: face?.art2, artBig: face?.artBig }, photo: !!face, tracks: all, groups, label: 'Artista', foot: free.find((a) => a.bio)?.bio,
      lines: [facts(total && songs(total), linked.length && `${linked.length} ${linked.length === 1 ? 'enlace' : 'enlaces'}`)],
      actions: h('button', { type: 'button', class: 'btn follow', onclick: edit }, 'Sus perfiles'),
      links: h('div', { class: 'links' }, pending ? h('button', { type: 'button', class: 'chip-link', onclick: () => editProfile(id, { read: true }) }, icon('refresh'), 'Leer su YouTube') : '',
        lacks && total > 0 && native.panel && h('button', { type: 'button', class: 'chip-link', onclick: bring }, ytLogo(), 'Traer todas sus canciones'), find, linked.map((l) => h('a', { class: 'chip-link', href: l.url, target: '_blank', rel: 'noopener' }, l.p === 'web' ? new URL(l.url).hostname.replace(/^www\./, '') : PLATFORMS[l.p], icon('out')))),
      menu: [queueAll(all), saveAsList(p.name, all), p.links.some((l) => l.p === 'youtube') && { icon: 'refresh', label: 'Traer lo nuevo de YouTube', run: () => editProfile(id, { read: true }) },
        { icon: 'pencil', label: 'Cambiar nombre', run: () => askName('Nombre del artista', p.name, (n) => store.patchProfile(id, { name: n }), 'Nombre del artista') },
        { icon: 'trash', label: 'Borrar perfil', run: () => { const undo = store.deleteProfile(id); history.back(); toast('Perfil borrado', { label: 'Deshacer', run: undo }); } }],
      empty: pending && (p.videos.length || !lacks || !native.panel)
        ? h('div', { class: 'empty' }, h('b', null, 'Falta leer su YouTube'), p.readAt ? 'Sus canciones se vuelven a leer cada mes, como pide YouTube.' : 'YouTube está enlazado, pero aún no ha dado sus canciones.', h('div', { class: 'btns center' }, h('button', { type: 'button', class: 'btn solid', onclick: () => editProfile(id, { read: true }) }, 'Leer sus canciones')))
        : lacks
          ? h('div', { class: 'empty' }, h('b', null, 'Falta un toque'), native.panel ? 'Abre su página de YouTube Music y toca su primera canción. Onda trae todas las demás.' : 'En YouTube Music, abre su página, toca «Mostrar todo» en sus canciones y pega aquí el enlace de esa lista.',
            h('div', { class: 'btns center' }, h('button', { type: 'button', class: 'btn solid', onclick: native.panel ? bring : edit }, native.panel ? 'Traer sus canciones' : 'Pegar el enlace')))
          : h('div', { class: 'empty' }, h('b', null, 'Aún no hay canciones'), linked.length ? 'De lo que has enlazado, nada se puede oír dentro de Onda. Añade su YouTube y saldrán aquí.' : 'Añade su YouTube y saldrán aquí.', h('div', { class: 'btns center' }, h('button', { type: 'button', class: 'btn solid', onclick: edit }, 'Buscar sus perfiles'))),
    };
  });
  fillCatalog(id);
  el.onhide = store.on('change', (e) => { if (e.detail === 'profiles' && store.profile(id)) el.reload(true); });
  return el;
}

/** Alguien conocido que se elige en el buscador: su perfil se llena solo. */
export function followKnown(person) {
  const p = store.createProfile(person.name);
  goTo(p.id);
  editProfile(p.id, { person });
}

export const newProfile = (name = '') => askName('¿Qué artista es?', name, (n) => { const p = store.createProfile(n); goTo(p.id); editProfile(p.id); }, 'Nombre del artista');

/** Se ha pegado o compartido el enlace de un artista: a qué perfil va. */
export function artistLink(l) {
  const go = (id) => { goTo(id); editProfile(id, { add: l }); };
  const guess = (l.handle ?? (l.p === 'soundcloud' ? new URL(l.url).pathname.slice(1) : '')).replace(/[-_.]+/g, ' ').trim();
  const row = (face, t1, onclick) => h('li', null, h('button', { type: 'button', onclick }, face, h('span', { class: 'grow' }, h('span', { class: 't1' }, t1))));
  return h('section', null, h('h2', null, `Es un artista de ${PLATFORMS[l.p]}`), h('p', { class: 'note' }, '¿A qué perfil lo añado?'), h('ul', { class: 'menu' },
    row(icon('plus'), 'Crear un perfil nuevo', () => askName('¿Qué artista es?', guess, (n) => go(store.createProfile(n).id), 'Nombre del artista')),
    store.profiles.map((p) => row(icon('person'), p.name, () => go(p.id)))));
}

/** Una canción suya que no estaba: se elige en YouTube y se queda en su perfil. */
async function addSong(id) {
  const { name } = store.profile(id);
  const video = await pickVideo(name, `Toca la canción de ${name} que falta`);
  const p = store.profile(id);
  if (!video || !p) return;
  if ([...p.videos.map((v) => v[0]), ...p.songs.map((s) => s[3])].includes(video.ref)) return toast('Esa ya la tenías');
  const before = p.songs;
  store.patchProfile(id, { songs: [[video.title, video.artist, 0, video.ref], ...before] });
  toast(`Añadida a ${name}`, { label: 'Deshacer', run: () => store.patchProfile(id, { songs: before }) });
}

// ---------- Su catálogo entero ----------
const tried = new Set();
/** Trae, sin molestar, los nombres de todas sus canciones. MusicBrainz se satura: si falla, se prueba otro día. */
async function fillCatalog(id) {
  const p = store.profile(id);
  if (!p || tried.has(id) || Date.now() - p.songsAt < 30 * DAY) return;
  tried.add(id);
  try {
    let { mbid } = p;
    for (const l of p.links) {
      if (mbid) break;
      mbid = (await artists.byLink(l))?.mbid;
    }
    if (!mbid) return;
    if (mbid !== p.mbid) store.patchProfile(id, { mbid });
    // De cien en cien y guardando cada tanda: si se corta, otro día sigue por ahí.
    for (let at = p.songsNext ?? 0, first = true; first || at; first = false) {
      const { recordings, next } = await artists.catalog(mbid, at);
      const one = store.profile(id);
      if (!one) return;
      at = next;
      store.patchProfile(id, { songs: cleanCatalog(recordings, one.songs), songsNext: next, ...(next ? {} : { songsAt: Date.now() }) });
    }
  } catch { tried.delete(id); }
}

// ---------- Panel para enlazar sus perfiles ----------
const HOW = () => (native.panel ? 'Toca «Traer todas sus canciones».' : 'En YouTube Music, abre su página, toca «Mostrar todo» en sus canciones y pega el enlace de esa lista.');
const MAIN = ['youtube', 'spotify', 'soundcloud', 'apple', 'audius', 'instagram', 'tiktok'];
const MORE = ['bandcamp', 'deezer', 'tidal', 'x', 'facebook', 'twitch'];

/** `read` lee ya su YouTube, `songs` va a por todas sus canciones, `add` añade un enlace y `person` es alguien que se acaba de elegir en el buscador. */
export function editProfile(id, { read = false, songs: straight = false, add: first = null, person = null } = {}) {
  let gone = false;
  let busy = false;
  let again = false; // cambió algo mientras se leía
  const d = sheet('Sus perfiles', (close) => {
    const status = h('p', { class: 'note', role: 'status' });
    const preview = h('div', { class: 'preview', hidden: true });
    const list = h('ul', { class: 'link-list' });
    const found = h('div');
    const guide = h('div', { class: 'btns' });
    const input = h('input', { type: 'text', inputmode: 'url', autocapitalize: 'off', placeholder: 'O pega un enlace', 'aria-label': 'Enlace de YouTube, Spotify, SoundCloud u otra web', autocomplete: 'off', spellcheck: 'false' });
    const say = (text, bad = false) => { status.textContent = text; status.classList.toggle('bad', bad); };
    const tell = (text, bad) => found.replaceChildren(h('p', { class: bad ? 'note bad' : 'note' }, text));
    const now = () => store.profile(id);
    const has = (p) => now().links.some((l) => l.p === p);
    const missing = () => MAIN.filter((p) => !has(p));
    let wide = false;

    function paint() {
      const linked = now().links.map((l) => h('li', { class: 'linked' }, icon('check'),
        h('span', { class: 'grow' }, h('span', { class: 't1' }, isSongs(l) ? (l.part ? `YouTube Music: ${l.part}` : 'Canciones de YouTube Music') : l.list ? 'Lista de YouTube' : PLATFORMS[l.p]), h('span', { class: 't2' }, l.url.replace(/^https:\/\/(www\.)?/, ''))),
        iconButton('close', `Quitar ${PLATFORMS[l.p]}`, () => {
          store.patchProfile(id, { links: now().links.filter((x) => x.url !== l.url) });
          paint();
          if (l.p === 'youtube') readVideos();
        })));
      const open = [...MAIN, ...(wide ? MORE : [])].filter((p) => !has(p)).map((p) => h('li', null, icon('circle'),
        h('span', { class: 'grow' }, h('span', { class: 't1' }, PLATFORMS[p])),
        h('button', { type: 'button', class: 'btn small', 'aria-label': `Buscar en ${PLATFORMS[p]}`, onclick: () => find(p) }, 'Buscar')));
      list.replaceChildren(...open, ...linked, wide ? '' : h('li', null, h('button', { type: 'button', class: 'more-links', onclick: () => { wide = true; paint(); } }, 'Más plataformas')));
      const left = missing().filter((p) => FINDERS[p]);
      const lacks = native.panel && lacksSongs(now());
      guide.replaceChildren(lacks ? h('button', { type: 'button', class: 'btn solid', onclick: () => bring() }, icon('plus'), 'Traer todas sus canciones') : '',
        native.panel && left.length > 1 ? h('button', { type: 'button', class: lacks ? 'btn' : 'btn solid', onclick: goThrough }, icon('search'), `Buscar los ${left.length} que faltan`) : '');
    }

    /** Filas para elegir a alguien. */
    function choose(title, people, pick, none) {
      const row = (face, t1, t2, onclick) => h('li', null, h('button', { type: 'button', onclick }, face, h('span', { class: 'grow' }, h('span', { class: 't1' }, t1), t2 ? h('span', { class: 't2' }, t2) : '')));
      found.replaceChildren(h('h3', null, title), h('ul', { class: 'menu' }, people.map((a) => row(a.art ? art(a, 'round') : icon('person'), a.name, a.sub, () => pick(a))), row(icon('close'), 'Ninguno', '', none ?? (() => found.replaceChildren()))));
      found.scrollIntoView({ block: 'nearest' });
    }

    /** Busca su perfil en una plataforma. En la app se abre aquí mismo y basta con tocarlo. */
    async function find(p) {
      const { name } = now();
      if (p === 'audius' || p === 'apple') {
        tell(`Buscando en ${PLATFORMS[p]}…`);
        const all = await (p === 'apple' ? artists.apple(name) : audius.searchArtists(name)).catch(() => null);
        if (gone) return;
        const near = p === 'apple' ? all : all?.filter((a) => a.link && fold(a.name).includes(fold(name))).slice(0, 6).map((a) => ({ ...a, sub: [a.verified && 'Verificado', a.count && songs(a.count)].filter(Boolean).join(' · '), link: { ...readLink(a.link), ref: a.ref } }));
        if (!near) return tell(`${PLATFORMS[p]} no responde ahora mismo.`, true);
        if (!near.length) return tell(`No hay nadie con ese nombre en ${PLATFORMS[p]}.`);
        return choose(`En ${PLATFORMS[p]}, ¿cuál es?`, near, (a) => { found.replaceChildren(); add([a.link]); });
      }
      if (native.panel) {
        const yt = p === 'youtube';
        const l = await pickProfile(name, p, { keep: yt });
        const list = l && yt ? await pickSongs(l, name) : null;
        if (l && !gone) add([l, list].filter(Boolean));
        return;
      }
      window.open(FINDERS[p].url(name), '_blank', 'noopener');
      say(`Abre su perfil en ${PLATFORMS[p]}, copia el enlace y toca Pegar.`);
    }

    /** Trae la lista con todas sus canciones. Devuelve si ha ido bien, o null si se cierra sin elegir. */
    async function bring() {
      const list = await pickSongs(now().links.find((l) => l.p === 'youtube' && (l.handle || l.channel)), now().name, { more: now().links.some(isSongs) });
      if (!list || gone) return null;
      return now().links.some((l) => l.url === list.url) ? readVideos() : add([list], { more: false });
    }

    /** Una plataforma detrás de otra: se toca su perfil o se salta. Con cada uno pueden salir los demás solos. */
    async function goThrough() {
      const got = [];
      const skipped = new Set();
      const next = () => missing().find((p) => FINDERS[p] && !skipped.has(p) && !got.some((l) => l.p === p));
      for (let p = next(); p; p = next()) {
        const l = await pickProfile(now().name, p, { skip: 'Saltar', keep: true });
        if (!l) break;
        if (l === 'saltar') { skipped.add(p); continue; }
        got.push(l);
        const asked = artists.byLink(l).catch(() => null);
        if (p === 'youtube') {
          const list = await pickSongs(l, now().name, { skip: 'Saltar' });
          if (!list) break;
          if (list !== 'saltar') got.push(list);
          say('Un momento…');
        }
        const who = await asked;
        if (who) got.push(...who.links.filter((x) => !got.some((y) => y.p === x.p)));
        if (native.left) break;
      }
      native.closePanel();
      if (!gone && got.length) await add(got);
    }

    /** Lee los vídeos de todos sus enlaces de YouTube. El reproductor se ve mientras tanto. */
    async function readVideos() {
      if (busy) { again = true; return false; }
      busy = true;
      again = false;
      let fine = false;
      const ids = new Set();
      const known = new Map(isOld(now()) ? [] : now().videos.map((v) => [v[0], v]));
      const fresh = Date.now() - now().readAt < 7 * DAY;
      let mute = 0; // listas que no han respondido
      let quiet = 0; // y vídeos
      const readList = async (one) => {
        say('Leyendo YouTube…');
        preview.hidden = false;
        return listIds(preview, one).catch((e) => { mute += !e.hidden; return []; });
      };
      try {
        for (const l of now().links.filter((x) => x.p === 'youtube')) {
          if (l.video) { ids.add(l.video); continue; }
          const [popular, everything] = l.list ? [l.list] : l.channel ? youtube.channelLists(l.channel) : [];
          if (!popular) continue;
          const got = await readList(popular);
          if (gone) return false;
          // El reproductor da 200 como mucho: si hay más, se suman las últimas que ha subido.
          if (everything && (!got.length || got.length > 190)) got.push(...await readList(everything));
          if (gone) return false;
          got.forEach((v) => ids.add(v));
        }
        const want = [...ids].slice(0, MAX);
        const ask = want.filter((v) => !fresh || !known.has(v));
        const titles = await youtube.titles(ask, (n, silent) => { quiet = silent; if (!gone) say(`Leyendo ${n} de ${ask.length}…`); });
        const by = new Map(titles.map((t) => [t.ref, [t.ref, t.title, t.artist, t.song ? 1 : 0]]));
        const videos = want.map((v) => by.get(v) ?? (fresh ? known.get(v) : null)).filter(Boolean);
        // Si algo no respondió, lo que ya se tenía se queda, con su fecha de entonces.
        const got = new Set(videos.map((v) => v[0]));
        const missed = mute + quiet > 0;
        const kept = missed ? [...known.values()].filter((v) => !got.has(v[0])) : [];
        store.patchProfile(id, { videos: [...videos, ...kept], readAt: kept.length || (missed && !videos.length) ? now().readAt : Date.now() });
        const lost = want.length - videos.length;
        const shut = !missed && !videos.length && lacksSongs(now()); // el canal no enseña su lista
        const part = lastPart(now());
        const shown = profileTracks(now());
        const count = shown.songs.length + shown.videos.length; // los videoclips no son canciones nuevas
        fine = !missed && !shut;
        say(shut ? `Con ese enlace YouTube no dice qué canciones tiene. ${HOW()}` : fine ? [count && `Listo: ${songs(count)} de YouTube.`, lost && `${lost} no ${lost === 1 ? 'deja' : 'dejan'} verse fuera de su web.`, part && `Lo último es solo «${part}». ${HOW()}`].filter(Boolean).join(' ') : 'No he podido leer todo lo de YouTube. Prueba otra vez en un rato.', missed);
      } catch { say('YouTube no responde ahora mismo. Prueba otra vez en un rato.', true); } finally {
        busy = false;
        preview.hidden = true;
        preview.replaceChildren();
      }
      return again && !gone ? readVideos() : fine;
    }

    /** Completa un enlace con lo que haga falta para leerlo, o explica qué le falta. */
    async function complete(l, alone) {
      if (l.p === 'youtube' && l.handle && !l.channel) {
        const channel = await artists.channelOf(l.handle);
        if (channel) return { ...l, channel };
        if (alone) say(`Añadido. ${HOW()}`);
      }
      if (l.p === 'audius' && !l.ref) { const a = await audius.byHandle(l.handle).catch(() => null); if (a) return { ...l, ref: a.ref }; }
      return l;
    }

    /** Añade enlaces y, con ellos, los que falten del mismo artista. Devuelve si todo ha ido bien. */
    async function add(links, { more = true } = {}) {
      say('Añadiendo…');
      let extra = [];
      if (more && missing().length) {
        for (const l of links) {
          const who = await artists.byLink(l).catch(() => null);
          if (!who) continue;
          if (who.mbid && !now()?.mbid) store.patchProfile(id, { mbid: who.mbid });
          extra = who.links.filter((x) => !has(x.p) && !links.some((y) => y.p === x.p));
          break;
        }
      }
      const full = [];
      for (const l of [...links, ...extra]) full.push(await complete(l, !links.some(isSongs) && !now().links.some(isSongs)));
      if (gone && !now()) return false;
      const before = now().links;
      const news = full.filter((l) => !before.some((b) => b.url === l.url || (l.channel && b.channel === l.channel)));
      if (status.textContent === 'Añadiendo…') say(!news.length ? 'Ya estaba.' : extra.length ? `Añadido. Con ese han salido ${extra.length} más.` : 'Añadido.');
      if (!news.length) return true;
      store.patchProfile(id, { links: [...before, ...news] });
      if (news.length > 1) found.replaceChildren(); // ya se sabe quién es
      paint();
      if (gone) return true;
      const fine = news.some((l) => l.p === 'youtube' && (l.channel || l.list || l.video)) ? await readVideos() : true;
      tried.delete(id);
      fillCatalog(id);
      return fine;
    }

    /** Se queda con alguien de las bases de datos: sus enlaces y su catálogo. */
    async function take(a) {
      tell(`Trayendo los enlaces de ${a.name}…`);
      const links = await artists.links(a).catch(() => null);
      if (gone) return false;
      if (!links) { tell('MusicBrainz no responde ahora mismo. Prueba otra vez.', true); return false; }
      found.replaceChildren();
      if (a.name.toLowerCase() === now().name) store.patchProfile(id, { name: a.name }); // se escribió sin mayúsculas
      if (a.mbid) store.patchProfile(id, { mbid: a.mbid });
      if (!links.length) { tell('Su ficha no tiene enlaces. Búscalos aquí abajo.'); fillCatalog(id); return false; }
      const fine = await add(links, { more: false });
      if (!gone && !has('youtube')) { say('Falta su canal de YouTube: toca Buscar para elegirlo.'); return false; }
      return fine;
    }

    /** Pregunta quién es a las bases de datos abiertas, para traer sus enlaces de una vez. */
    async function lookUp(deep = false) {
      tell('Buscando quién es…');
      const r = await artists.search(now().name, deep).catch(() => null);
      if (gone) return;
      if (!r) return tell('MusicBrainz no responde ahora mismo. Busca sus perfiles aquí abajo.', true);
      if (!r.people.length) return tell('No sale en las bases de datos de artistas. Busca sus perfiles aquí abajo.');
      choose(r.people.length > 1 ? '¿Cuál es?' : '¿Es este?', r.people, take, () => (r.more ? lookUp(true) : found.replaceChildren()));
    }

    paint();
    const alone = now().links.length < 2;
    setTimeout(async () => {
      // Elegido en el buscador: se trae todo y, si no falta nada, se cierra solo.
      if (person) { if (await take(person) && !gone) { close(); toast(status.textContent); } return; }
      if (straight) {
        const fine = await bring();
        if (gone) return;
        if (fine !== false) close();
        const part = lastPart(now());
        if (fine && part) toast(`Añadido «${part}». Puede haber más`, { label: 'Traer más', run: () => editProfile(id, { songs: true }) });
        else if (fine) toast(status.textContent);
        return;
      }
      if (first) add([first]); else if (read) readVideos();
      if (alone && !read && !first) lookUp();
    });
    return h('div', { class: 'edit-links' }, status, preview, found, guide, list,
      h('form', { class: 'inline', onsubmit: (e) => {
        e.preventDefault();
        const l = readLink(input.value);
        if (!l) return say('Eso no es un enlace. En su app, toca Compartir y Copiar enlace.', true);
        input.value = '';
        add([l]);
      } }, input, navigator.clipboard?.readText && !native.on
        ? h('button', { type: 'button', class: 'btn', onclick: async (e) => { try { input.value = await navigator.clipboard.readText(); e.target.form.requestSubmit(); } catch { input.focus(); } } }, 'Pegar') : '',
      h('button', { class: 'btn solid' }, 'Añadir')),
      h('p', { class: 'note small' }, 'De YouTube y Audius se escucha aquí. Spotify, SoundCloud y las demás no dejan mezclar su música con otras, así que se abren en su app.'));
  }, { sub: store.profile(id).name });
  d.addEventListener('close', () => { gone = true; });
}
