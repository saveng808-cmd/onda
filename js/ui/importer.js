// Importar listas de YouTube y de Spotify.
import { h, icon, iconButton, toast, ytLogo } from './dom.js';
import { link } from './rows.js';
import { store } from '../core/store.js';
import { listIds } from '../core/yt.js';
import { readLists, fromText, fromCsv } from '../core/lists.js';
import { finder, toFind } from '../sources/finder.js';
import { youtube, playlistId, cannotImport } from '../sources/youtube.js';

const songs = (n) => `${n.toLocaleString('es')} ${n === 1 ? 'canción' : 'canciones'}`;
const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
/** Va a otra pantalla sin dejar esta en el botón de atrás. */
const leaveTo = (hash) => location.replace(hash);

/** Lo que se comparte con Onda desde otra app: devuelve la pantalla que toca. */
export function sharedRoute(text) {
  const url = String(text).match(/https?:\/\/\S+/)?.[0] ?? '';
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
  toast(!rest ? 'Todas suenan sin anuncios' : `${hits} de ${pending.length} están en las fuentes libres. ${youtube.ready ? 'El resto se busca en YouTube al ponerlas' : 'Para el resto hace falta tu clave de YouTube'}`);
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
    const boxes = lists.map((l, i) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, value: i }), h('span', { class: 'grow' }, h('span', { class: 't1' }, l.name), h('span', { class: 't2' }, songs(l.songs.length)))));
    const chosen = () => boxes.map((b) => b.firstChild).filter((b) => b.checked).map((b) => lists[b.value]);
    const ok = h('button', { type: 'button', class: 'btn solid', onclick: () => save(chosen()) });
    const all = h('button', { type: 'button', class: 'link', onclick: () => { const on = chosen().length < lists.length; for (const b of boxes) b.firstChild.checked = on; count(); } });
    const count = () => { const n = chosen().length; ok.textContent = n === 1 ? 'Importar 1 lista' : `Importar ${n} listas`; ok.disabled = !n; all.textContent = n < lists.length ? 'Marcar todas' : 'Quitar todas'; };
    const box = h('div', { onchange: count }, h('div', { class: 'row-head' }, h('h2', null, '¿Cuáles quieres?'), all), boxes, h('div', { class: 'btns' }, ok));
    count();
    choice.replaceChildren(box);
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  const spotify = /spotify\./.test(shared);
  const el = h('div', { class: 'view settings' },
    h('header', { class: 'top' }, iconButton('back', 'Volver', () => history.back()), h('h1', null, 'Importar listas')),
    h('section', null, h('h2', { class: 'with-logo' }, ytLogo(), h('label', { for: 'yt-list' }, 'YouTube')),
      h('p', null, 'Pega el enlace de una lista tuya o de un amigo. Tiene que ser pública u oculta.'),
      h('form', { class: 'inline', onsubmit: (e) => { e.preventDefault(); fromYouTube(); } }, url, go),
      status, preview,
      youtube.ready ? '' : h('p', { class: 'note' }, 'Sin tu clave de YouTube se leen hasta 200 vídeos por lista.')),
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
