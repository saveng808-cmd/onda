// Tus propios archivos, guardados dentro de la app para oírlos sin conexión.
import { readTags, fromFileName } from '../core/id3.js';

let opening;
function open() {
  opening ??= new Promise((ok, no) => {
    const req = indexedDB.open('onda', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('meta', { keyPath: 'ref' });
      req.result.createObjectStore('files');
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => { opening = null; no(req.error); };
  });
  return opening;
}

async function tx(stores, mode, work) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(stores, mode);
    const req = work(t);
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}

const covers = new Map(); // ref → dirección temporal de la carátula

function toTrack(m) {
  if (m.cover && !covers.has(m.ref)) covers.set(m.ref, URL.createObjectURL(m.cover));
  return { id: `local:${m.ref}`, src: 'local', ref: m.ref, title: m.title, artist: m.artist || '', album: m.album || '', dur: m.dur || 0, size: m.size, addedAt: m.addedAt };
}

function duration(file) {
  return new Promise((ok) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    const end = (v) => { clearTimeout(timer); a.removeAttribute('src'); URL.revokeObjectURL(url); ok(v); };
    const timer = setTimeout(() => end(0), 5000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => end(Number.isFinite(a.duration) ? Math.round(a.duration) : 0);
    a.onerror = () => end(-1);
    a.src = url;
  });
}

export const local = {
  coverUrl: (ref) => covers.get(ref) ?? null,

  async all() {
    const rows = await tx(['meta'], 'readonly', (t) => t.objectStore('meta').getAll());
    return rows.sort((a, b) => (a.artist || '~').localeCompare(b.artist || '~', 'es') || (a.album || '').localeCompare(b.album || '', 'es') || a.ref.localeCompare(b.ref, 'es', { numeric: true })).map(toTrack);
  },

  async search(text) {
    const fold = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const words = fold(text).split(/\s+/).filter(Boolean);
    return (await this.all()).filter((t) => { const hay = fold(`${t.title} ${t.artist} ${t.album}`); return words.every((w) => hay.includes(w)); });
  },

  async url(ref) {
    const file = await tx(['files'], 'readonly', (t) => t.objectStore('files').get(ref));
    if (!file) throw new Error('Ese archivo ya no está en este dispositivo.');
    return URL.createObjectURL(file);
  },

  /** Devuelve cuántos se han añadido, repetidos y no válidos. */
  async add(files, onProgress = () => {}) {
    const out = { added: 0, repeated: 0, bad: 0 };
    navigator.storage?.persist?.().catch(() => {});
    const have = new Set(await tx(['meta'], 'readonly', (t) => t.objectStore('meta').getAllKeys()));
    let n = 0;
    for (const file of files) {
      onProgress(++n, files.length);
      const ref = `${file.name}|${file.size}`;
      if (have.has(ref)) { out.repeated++; continue; }
      const dur = await duration(file);
      if (dur < 0) { out.bad++; continue; }
      const tags = await readTags(file).catch(() => ({}));
      const named = fromFileName(file.name);
      const meta = {
        ref, dur, size: file.size, addedAt: Date.now(), cover: tags.cover ?? null, album: tags.album || '',
        title: tags.title || named.title, artist: tags.artist || (tags.title ? '' : named.artist) || '',
      };
      await tx(['meta', 'files'], 'readwrite', (t) => { t.objectStore('files').put(file, ref); t.objectStore('meta').put(meta); });
      have.add(ref);
      out.added++;
    }
    return out;
  },

  async remove(ref) {
    await tx(['meta', 'files'], 'readwrite', (t) => { t.objectStore('files').delete(ref); t.objectStore('meta').delete(ref); });
    if (covers.has(ref)) { URL.revokeObjectURL(covers.get(ref)); covers.delete(ref); }
  },
};
