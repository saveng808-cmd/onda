// Perfiles de artistas: junta en una página lo que tienen en cada plataforma.
// De YouTube y Audius se escucha aquí. Las demás no dejan mezclar su música con otras
// fuentes: van como botones que abren su perfil.
import { h, icon, iconButton, toast, sheet, askName, ytLogo } from './dom.js';
import { page, queueAll, saveAsList, openIn, facts, empty, songs } from './views.js';
import { link } from './rows.js';
import { searchChannel } from './connect.js';
import { store } from '../core/store.js';
import { native } from '../core/native.js';
import { listIds } from '../core/yt.js';
import { readLink, PLATFORMS } from '../core/links.js';
import { audius } from '../sources/audius.js';
import { youtube } from '../sources/youtube.js';
import { artists } from '../sources/artists.js';

const DAY = 24 * 3600 * 1000;
const MAX = 600;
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
    const old = Date.now() - p.readAt > 30 * DAY; // YouTube no deja guardar sus datos más tiempo
    const pending = old && p.links.some((l) => l.channel || l.list || l.video);
    const videos = old ? [] : p.videos.map((v) => youtube.fromSaved(v, p.readAt));
    const open = free.flatMap((a) => a.tracks);
    const groups = [
      { title: h('h2', { class: 'with-logo' }, ytLogo(), 'YouTube'), tracks: videos },
      { title: h('h2', null, 'Audius'), note: 'Suenan también con la pantalla apagada.', tracks: open },
    ].filter((g) => g.tracks.length);
    const face = free.find((a) => a.art) ?? (videos[0] && { art: videos[0].art, artBig: `https://i.ytimg.com/vi/${videos[0].ref}/maxresdefault.jpg` });
    const all = groups.flatMap((g) => g.tracks);
    const edit = () => editProfile(id);
    return {
      title: p.name, item: { name: p.name, art: face?.art, art2: face?.art2, artBig: face?.artBig }, photo: !!face, tracks: all, groups, label: 'Artista', foot: free.find((a) => a.bio)?.bio,
      lines: [facts(all.length && songs(all.length), p.links.length && `${p.links.length} ${p.links.length === 1 ? 'enlace' : 'enlaces'}`)],
      actions: h('button', { type: 'button', class: 'btn follow', onclick: edit }, 'Editar enlaces'),
      links: h('div', { class: 'links' }, pending ? h('button', { type: 'button', class: 'chip-link', onclick: () => editProfile(id, { read: true }) }, icon('refresh'), 'Leer su YouTube') : '', p.links.filter((l) => !l.list && !l.video).map((l) => h('a', { class: 'chip-link', href: l.url, target: '_blank', rel: 'noopener' }, l.p === 'web' ? new URL(l.url).hostname.replace(/^www\./, '') : PLATFORMS[l.p], icon('out')))),
      menu: [queueAll(all), saveAsList(p.name, all), p.links.some((l) => l.p === 'youtube') && { icon: 'refresh', label: 'Traer lo nuevo de YouTube', run: () => editProfile(id, { read: true }) },
        { icon: 'pencil', label: 'Cambiar nombre', run: () => askName('Nombre del artista', p.name, (n) => store.patchProfile(id, { name: n }), 'Nombre del artista') },
        { icon: 'trash', label: 'Borrar perfil', run: () => { const undo = store.deleteProfile(id); history.back(); toast('Perfil borrado', { label: 'Deshacer', run: undo }); } }],
      empty: pending
        ? h('div', { class: 'empty' }, h('b', null, 'Falta leer su YouTube'), 'Sus canciones se vuelven a leer cada mes, como pide YouTube.', h('div', { class: 'btns center' }, h('button', { type: 'button', class: 'btn solid', onclick: () => editProfile(id, { read: true }) }, 'Leer su canal')))
        : h('div', { class: 'empty' }, h('b', null, 'Aún no hay canciones'), 'Añade su canal de YouTube y aparecerán aquí.', h('div', { class: 'btns center' }, h('button', { type: 'button', class: 'btn solid', onclick: edit }, 'Añadir enlaces'))),
    };
  });
  el.onhide = store.on('change', (e) => { if (e.detail === 'profiles' && store.profile(id)) el.reload(true); });
  return el;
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

// ---------- Panel para poner los enlaces ----------
export function editProfile(id, { read = false, add: first = null } = {}) {
  let gone = false;
  let busy = false;
  let again = false; // cambió algo mientras se leía
  const d = sheet('Sus plataformas', () => {
    const status = h('p', { class: 'note', role: 'status' });
    const preview = h('div', { class: 'preview', hidden: true });
    const list = h('ul', { class: 'link-list' });
    const found = h('div');
    const input = h('input', { type: 'text', inputmode: 'url', autocapitalize: 'off', placeholder: 'Pega un enlace', 'aria-label': 'Enlace de YouTube, Spotify, SoundCloud u otra web', autocomplete: 'off', spellcheck: 'false' });
    const say = (text, bad = false) => { status.textContent = text; status.classList.toggle('bad', bad); };
    const now = () => store.profile(id);

    function paint() {
      list.replaceChildren(...now().links.map((l) => h('li', null,
        h('span', { class: 'grow' }, h('span', { class: 't1' }, PLATFORMS[l.p]), h('span', { class: 't2' }, l.url.replace(/^https:\/\/(www\.)?/, ''))),
        iconButton('close', `Quitar ${PLATFORMS[l.p]}`, () => {
          store.patchProfile(id, { links: now().links.filter((x) => x.url !== l.url) });
          paint();
          if (l.p === 'youtube') readVideos();
        }))));
    }

    /** Lee los vídeos de todos sus enlaces de YouTube. El reproductor se ve mientras tanto. */
    async function readVideos() {
      if (busy) { again = true; return; }
      busy = true;
      again = false;
      const ids = new Set();
      const known = new Map(now().videos.map((v) => [v[0], v]));
      const fresh = Date.now() - now().readAt < 7 * DAY;
      let failed = 0;
      let mute = 0;
      try {
        for (const l of now().links.filter((x) => x.p === 'youtube')) {
          if (l.video) { ids.add(l.video); continue; }
          const tries = l.list ? [l.list] : l.channel ? youtube.channelLists(l.channel) : [];
          let got = [];
          for (const one of tries) {
            say('Leyendo YouTube…');
            preview.hidden = false;
            got = await listIds(preview, one).catch(() => []);
            if (gone) return;
            if (got.length) break;
          }
          if (tries.length && !got.length) failed++;
          got.forEach((v) => ids.add(v));
        }
        const want = [...ids].slice(0, MAX);
        const ask = want.filter((v) => !fresh || !known.has(v));
        const titles = await youtube.titles(ask, (n, silent) => { mute = silent; if (!gone) say(`Leyendo ${n} de ${ask.length}…`); });
        const by = new Map(titles.map((t) => [t.ref, [t.ref, t.title, t.artist]]));
        const videos = want.map((v) => by.get(v) ?? (fresh ? known.get(v) : null)).filter(Boolean);
        // Si algo no respondió, lo que ya se tenía se queda, con su fecha de entonces.
        const got = new Set(videos.map((v) => v[0]));
        const kept = failed || mute ? [...known.values()].filter((v) => !got.has(v[0])) : [];
        store.patchProfile(id, { videos: [...videos, ...kept], readAt: kept.length ? now().readAt : Date.now() });
        const lost = want.length - videos.length;
        say(failed || mute ? 'No he podido leer todo lo de YouTube. Prueba otra vez en un rato.' : [videos.length && `Listo: ${songs(videos.length)} de YouTube.`, lost && `${lost} no ${lost === 1 ? 'deja' : 'dejan'} verse fuera de su web.`].filter(Boolean).join(' '), failed + mute > 0);
      } catch { say('YouTube no responde ahora mismo. Prueba otra vez en un rato.', true); } finally {
        busy = false;
        preview.hidden = true;
        preview.replaceChildren();
      }
      if (again && !gone) await readVideos();
    }

    /** Completa un enlace con lo que haga falta para leerlo, o explica qué le falta. */
    async function complete(l) {
      if (l.p === 'youtube' && l.handle) {
        const channel = await artists.channelOf(l.handle);
        if (channel) return { ...l, channel };
        say('Lo guardo, pero con ese enlace YouTube no me dice qué canal es. Busca al artista en YouTube Music, toca Compartir y pega ese otro.', true);
      }
      if (l.p === 'audius' && !l.ref) { const a = await audius.byHandle(l.handle).catch(() => null); if (a) return { ...l, ref: a.ref }; }
      return l;
    }

    async function add(links) {
      say('Añadiendo…');
      const full = [];
      for (const l of links) full.push(await complete(l));
      if (gone) return;
      const before = now().links;
      const news = full.filter((l) => !before.some((b) => b.url === l.url || (l.channel && b.channel === l.channel)));
      if (status.textContent === 'Añadiendo…') say(news.length ? 'Añadido.' : 'Ya estaba.');
      if (!news.length) return;
      store.patchProfile(id, { links: [...before, ...news] });
      paint();
      if (news.some((l) => l.p === 'youtube' && (l.channel || l.list || l.video))) await readVideos();
    }

    /** Pregunta quién es a las bases de datos abiertas, para traer sus enlaces de una vez. */
    async function lookUp(deep = false) {
      const tell = (text, bad) => found.replaceChildren(h('p', { class: bad ? 'note bad' : 'note' }, text));
      tell('Buscando sus enlaces…');
      const d = await artists.search(now().name, deep).catch(() => null);
      if (gone) return;
      if (!d) return tell('MusicBrainz no responde ahora mismo. Pega tú sus enlaces.', true);
      if (!d.people.length) return tell('No lo encuentro en Wikidata ni en MusicBrainz. Pega tú sus enlaces.');
      const row = (face, t1, t2, onclick) => h('li', null, h('button', { type: 'button', onclick }, face, h('span', { class: 'grow' }, h('span', { class: 't1' }, t1), t2 ? h('span', { class: 't2' }, t2) : '')));
      found.replaceChildren(h('h3', null, d.people.length > 1 ? '¿Cuál es?' : '¿Es este?'), h('ul', { class: 'menu' },
        d.people.map((a) => row(icon('person'), a.name, a.sub, async () => {
          tell(`Trayendo los enlaces de ${a.name}…`);
          const links = await artists.links(a).catch(() => null);
          if (gone) return;
          if (!links) return tell('MusicBrainz no responde ahora mismo. Prueba otra vez.', true);
          if (!links.length) return tell('Su ficha no tiene enlaces. Pega tú los suyos.');
          found.replaceChildren();
          if (a.name.toLowerCase() === now().name) store.patchProfile(id, { name: a.name }); // se escribió sin mayúsculas
          await add(links);
          if (!gone && !now().links.some((l) => l.p === 'youtube')) say('Falta su canal de YouTube: su ficha no lo tiene. Añádelo tú y sonarán sus canciones.');
        })),
        row(icon('close'), 'Ninguno', '', () => (d.more ? lookUp(true) : found.replaceChildren()))));
    }


    paint();
    const alone = now().links.length < 2;
    setTimeout(() => { if (first) add([first]); else if (read) readVideos(); if (alone && !read) lookUp(); });
    return h('div', { class: 'edit-links' },
      h('form', { class: 'inline', onsubmit: (e) => {
        e.preventDefault();
        const l = readLink(input.value);
        if (!l) return say('Eso no es un enlace. En su app, toca Compartir y Copiar enlace.', true);
        input.value = '';
        add([l]);
      } }, input, h('button', { class: 'btn solid' }, 'Añadir')),
      status, preview, found, list,
      h('div', { class: 'btns' },
        native.youtube ? h('button', { type: 'button', class: 'btn', onclick: () => searchChannel(now().name, (channel) => add([readLink(`https://www.youtube.com/channel/${channel}`)])) }, ytLogo(), 'Elegir su canal') : '',
        h('button', { type: 'button', class: 'btn', onclick: () => lookUp() }, icon('search'), 'Buscar sus enlaces')),
      h('p', { class: 'note small' }, 'De YouTube y Audius se escucha aquí. Spotify, SoundCloud y las demás no dejan mezclar su música con otras, así que se abren en su app.'));
  }, { sub: store.profile(id).name });
  d.addEventListener('close', () => { gone = true; });
}
