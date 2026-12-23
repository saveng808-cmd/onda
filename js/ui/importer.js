// Importar listas de YouTube y de Spotify.
import { h, icon, iconButton, toast, ytLogo } from './dom.js';
import { link } from './rows.js';
import { store } from '../core/store.js';
import { listIds } from '../core/yt.js';
import { account } from '../core/account.js';
import { googleSignIn } from './connect.js';
import { readLists, fromText, fromCsv } from '../core/lists.js';
import { readLink, isArtist } from '../core/links.js';
import { finder, toFind } from '../sources/finder.js';
import { youtube, playlistId, cannotImport } from '../sources/youtube.js';

const songs = (n) => `${n.toLocaleString('es')} ${n === 1 ? 'canción' : 'canciones'}`;
const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
/** Va a otra pantalla sin dejar esta en el botón de atrás. */
const leaveTo = (hash) => location.replace(hash);

/** Lo que se comparte con Onda desde otra app: devuelve la pantalla que toca. */
export function sharedRoute(text) {
  const url = String(text).match(/https?:\/\/\S+/)?.[0] ?? '';
  if (isArtist(readLink(url))) return link('buscar', url);
  if (playlistId(url) || /^https:\/\/([\w-]+\.)*spotify\.(com|link)\//.test(url)) return link('importar', url);
  return url ? link('buscar', url) : null;
}

/** Busca en segundo plano cuáles de las importadas están en las fuentes sin anuncios. */
async function checkFree(tracks) {
  const pending = tracks.filter((t) => t.src === 'find').slice(0, 1000);
  let hits = 0;
  let next = 0;
  let batch = new Map();
  const flush = () => { if (batch.size) store.replaceTracks(batch); batch = new Map(); };
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < pending.length) {
      const t = pending[next++];
      const real = await finder.free(t).catch(() => null);
      if (!real) continue;
      hits++;
      batch.set(t.id, real);
      if (batch.size >= 15) flush();
    }
  }));
  flush();
  const rest = pending.length - hits;
  toast(!rest ? 'Todas suenan sin anuncios' : `${hits} de ${pending.length} están en las fuentes libres. ${youtube.ready ? 'El resto se busca en YouTube al ponerlas' : 'El resto, al tocarlas, se traen de YouTube'}`);
}

/** Lista con casillas: [{ name, sub, on }]. `run` recibe las marcadas y el botón. */
function pick(host, title, items, run) {
  const boxes = items.map((l, i) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: l.on, value: i }), h('span', { class: 'grow' }, h('span', { class: 't1' }, l.name), l.sub ? h('span', { class: 't2' }, l.sub) : '')));
  const chosen = () => boxes.map((b) => b.firstChild).filter((b) => b.checked).map((b) => items[b.value]);
  const ok = h('button', { type: 'button', class: 'btn solid', onclick: () => { ok.disabled = true; run(chosen(), ok); } });
  const all = h('button', { type: 'button', class: 'link', onclick: () => { const on = chosen().length < items.length; for (const b of boxes) b.firstChild.checked = on; count(); } });
  const count = () => { const n = chosen().length; ok.textContent = !n ? 'Importar' : n === 1 ? 'Importar 1 lista' : `Importar ${n} listas`; ok.disabled = !n; all.textContent = n < items.length ? 'Marcar todas' : 'Quitar todas'; };
  count();
  host.replaceChildren(h('div', { class: 'pick', onchange: count }, h('div', { class: 'row-head' }, h('h3', null, title), all), boxes, h('div', { class: 'btns' }, ok)));
}

export function importer(shared = '') {
  // ---------- YouTube ----------
  const status = h('p', { class: 'note', role: 'status' });
  const preview = h('div', { class: 'preview', hidden: true });
  const url = h('input', { type: 'url', id: 'yt-list', placeholder: 'https://youtube.com/playlist?list=…', autocomplete: 'off', spellcheck: 'false', value: playlistId(shared) ? shared : '' });
  const go = h('button', { class: 'btn solid' }, 'Importar');
  let gone = false;

  async function fromYouTube() {
    const id = playlistId(url.value);
    const problem = id ? cannotImport(id) : 'Eso no es el enlace de una lista. En YouTube, abre la lista y toca Compartir.';
    status.classList.toggle('bad', !!problem);
    if (problem) { status.textContent = problem; return; }
    go.disabled = true;
    try {
      let name;
      let tracks;
      let total;
      status.textContent = 'Leyendo la lista…';
      if (youtube.ready) {
        ({ name, tracks } = await youtube.playlist(id));
        total = tracks.length;
      } else {
        name = await youtube.playlistName(id);
        preview.hidden = false;
        const ids = await listIds(preview, id);
        total = ids.length;
        tracks = await youtube.titles(ids, (n) => { status.textContent = `Leyendo ${n} de ${total}…`; });
      }
      if (gone) return;
      if (!tracks.length) throw new Error('En esa lista no hay vídeos que se puedan ver fuera de YouTube.');
      const mine = store.lists.find((l) => l.yt === id);
      const list = mine ?? store.createList(name, tracks, { yt: id });
      const fresh = mine ? store.addAllToList(mine.id, tracks) : 0;
      const lost = total - tracks.length;
      toast([mine ? (fresh ? `${songs(fresh)} de más` : 'Ya estaba al día') : `${songs(list.tracks.length)} en «${list.name}»`, lost && `${lost} no ${lost === 1 ? 'deja' : 'dejan'} verse fuera de YouTube`].filter(Boolean).join('. '));
      leaveTo(link('lista', list.id));
    } catch (e) {
      status.classList.add('bad');
      status.textContent = e.message;
      preview.hidden = true;
      preview.replaceChildren();
    } finally { go.disabled = false; }
  }

  // ---------- Listas de tu cuenta ----------
  const mineBox = h('div');
  const limit = h('p', { class: 'note' }, 'Se leen hasta 200 vídeos por lista.');
  function paintMine() {
    limit.hidden = youtube.ready;
    if (!account.can) return;
    if (!account.on) return mineBox.replaceChildren(googleSignIn(paintMine), h('p', { class: 'or' }, 'o con un enlace'));
    mineBox.replaceChildren(h('p', { class: 'note', role: 'status' }, 'Buscando tus listas…'));
    youtube.mine().then((lists) => pick(mineBox, 'Tus listas de YouTube', lists.map((l) => ({ ...l, on: false, sub: l.count == null ? '' : l.count === 1 ? '1 vídeo' : `${l.count} vídeos` })), async (chosen, button) => {
      const made = [];
      for (const l of chosen) {
        button.textContent = `Trayendo «${l.name}»…`;
        try {
          const { tracks } = await youtube.playlist(l.id, l.name);
          const old = store.lists.find((x) => x.yt === l.id);
          if (old) store.addAllToList(old.id, tracks);
          made.push(old ?? store.createList(l.name, tracks, { yt: l.id }));
        } catch (e) { toast(`${l.name}: ${e.message}`); }
      }
      if (gone || !made.length) return paintMine();
      toast(made.length === 1 ? `«${made[0].name}» importada` : `${made.length} listas importadas`);
      leaveTo(made.length === 1 ? link('lista', made[0].id) : '#/biblioteca');
    })).catch((e) => mineBox.replaceChildren(h('p', { class: 'note bad' }, e.message, ' ', h('button', { type: 'button', class: 'link', onclick: paintMine }, 'Reintentar')), account.on ? '' : googleSignIn(paintMine)));
  }

  // ---------- Archivo o texto ----------
  const choice = h('div');
  const picker = h('input', { type: 'file', accept: '.zip,.json,.csv,.txt,application/zip,application/json,text/csv,text/plain', multiple: true, hidden: true });
  picker.addEventListener('change', async () => {
    const lists = [];
    let problem = '';
    for (const f of picker.files) try { lists.push(...await readLists(f)); } catch (e) { problem = e.message; }
    picker.value = '';
    if (lists.length) choose(lists); else toast(problem || 'No encuentro listas en ese archivo.');
  });

  function save(lists) {
    const made = lists.map((l) => store.createList(l.name, l.songs.map(toFind)));
    toast(`${made.length === 1 ? `«${made[0].name}» importada` : `${made.length} listas importadas`}. Miro qué suena sin anuncios…`);
    checkFree(made.flatMap((l) => l.tracks));
    leaveTo(made.length === 1 ? link('lista', made[0].id) : '#/biblioteca');
  }

  function choose(lists) {
    if (lists.length === 1) return save(lists);
    pick(choice, '¿Cuáles quieres?', lists.map((l) => ({ ...l, on: true, sub: songs(l.songs.length) })), save);
    choice.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const name = h('input', { type: 'text', maxlength: 80, placeholder: 'Nombre de la lista', 'aria-label': 'Nombre de la lista' });
  const area = h('textarea', { rows: 6, placeholder: 'Rosalía - Malamente\nDaft Punk - One More Time', 'aria-label': 'Canciones, una por línea', spellcheck: 'false' });
  const pasted = h('form', { class: 'stack', onsubmit: (e) => {
    e.preventDefault();
    const title = name.value.trim() || 'Lista importada';
    const lists = fromCsv(area.value, title) ?? fromText(area.value, title);
    if (lists.length) return save(lists);
    toast(/spotify\.com/.test(area.value) ? 'Los enlaces de Spotify no llevan el nombre de las canciones. Escribe artista y título.' : 'Escribe una canción por línea.');
  } }, name, area, h('button', { class: 'btn' }, 'Importar texto'));

  paintMine();
  const spotify = /spotify\./.test(shared);
  const el = h('div', { class: 'view settings' },
    h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back()), h('h1', null, 'Importar listas')),
    h('section', null, h('h2', { class: 'with-logo' }, ytLogo(), h('label', { for: 'yt-list' }, 'YouTube')),
      mineBox,
      h('p', null, 'Pega el enlace de una lista tuya o de un amigo. Tiene que ser pública u oculta.'),
      h('form', { class: 'inline', onsubmit: (e) => { e.preventDefault(); fromYouTube(); } }, url, go),
      status, preview,
      limit),
    h('section', { id: 'spotify' }, h('h2', null, 'Spotify'),
      spotify ? h('p', { class: 'note bad' }, 'Spotify no deja que otras apps lean sus listas desde un enlace. Se hace así:') : '',
      h('ol', null,
        h('li', null, 'En ', out('https://www.spotify.com/account/privacy/', 'la privacidad de tu cuenta'), ', pide «Datos de la cuenta».'),
        h('li', null, 'Spotify tarda unos días en mandarte un ZIP por correo.'),
        h('li', null, 'Elige aquí ese ZIP y marca las listas que quieras.')),
      h('p', null, 'Trae tus listas y las que tengas guardadas. Para la de un amigo, guárdala antes en tu biblioteca o pídele su archivo.'),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn solid', onclick: () => picker.click() }, icon('file'), 'Elegir archivo'), picker),
      h('p', { class: 'note' }, 'También vale un CSV, como los de Exportify o TuneMyMusic.'),
      choice,
      h('details', null, h('summary', null, 'Escribir o pegar canciones'), pasted)));
  el.onshow = () => { if (playlistId(shared)) { const first = shared; shared = ''; if (first) fromYouTube(); } else if (spotify) el.querySelector('#spotify').scrollIntoView(); };
  el.onhide = () => { gone = true; };
  return el;
}
