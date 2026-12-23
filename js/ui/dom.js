// Piezas básicas de pantalla. Los textos ajenos entran siempre como texto, nunca como HTML.
import { local } from '../sources/local.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || (v === false && !k.startsWith('aria-'))) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [name, val] of Object.entries(v)) el.style.setProperty(name, val);
    else el.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const PATHS = {
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/>',
  library: '<path d="M4 5v14M9 5v14M14 5.5l5.5 13"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  play: '<path class="fill" d="M7 4.500v15l12.5-7.500z"/>',
  pause: '<path class="fill" d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/>',
  next: '<path class="fill" d="M5 5v14l10-7z"/><path d="M18 5v14" stroke-width="2.5"/>',
  prev: '<path class="fill" d="M19 5v14L9 12z"/><path d="M6 5v14" stroke-width="2.5"/>',
  shuffle: '<path d="M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.7 0 2.9-1.2 4-2.900M13.5 9.900c1.1-1.7 2.3-2.9 4-2.900H21M18.5 4.5 21 7l-2.5 2.500M18.5 14.5 21 17l-2.5 2.5"/>',
  repeat: '<path d="M4 11V9.500A2.5 2.5 0 0 1 6.5 7H20M17.5 4.5 20 7l-2.5 2.500M20 13v1.500a2.5 2.5 0 0 1-2.5 2.500H4M6.5 14.5 4 17l2.5 2.5"/>',
  heart: '<path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11-8.5 11z"/>',
  more: '<g class="fill"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></g>',
  down: '<path d="m5 9 7 7 7-7"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  queue: '<path d="M4 6h16M4 11h16M4 16h8"/><path class="fill" d="M15 14v7l5.5-3.500z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  addlist: '<path d="M4 6h16M4 11h10M4 16h7M17.5 13v8M13.5 17h8"/>',
  out: '<path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pencil: '<path d="m4 20 1-4L16 5l3 3L8 19z"/>',
  grip: '<path d="M5 9h14M5 15h14"/>',
  sort: '<path d="M8 4v16M4.5 16.5 8 20l3.5-3.500M16 20V4M12.5 7.5 16 4l3.5 3.5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.5-4.5 3.5-7 8-7s7.5 2.5 8 7"/>',
  disc: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};

export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;
  return t.content.firstChild;
}

export function ytLogo() {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="yt-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f00" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.070 0 12 0 12s0 3.930.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.930 24 12 24 12s0-3.930-.502-5.814z"/><path fill="#fff" d="M9.545 15.568V8.432L15.818 12z"/></svg>';
  return t.content.firstChild;
}

export const iconButton = (name, label, onclick, props = {}) => h('button', { type: 'button', class: 'ico', 'aria-label': label, title: label, onclick, ...props }, icon(name));

/** Carátula; si no hay o no carga, un trozo de dial con la inicial. */
export function art(item, cls = '') {
  const box = h('span', { class: `art ${cls}`, 'aria-hidden': 'true' });
  const letter = (item.title || item.name || '?').replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase() || '?';
  const blank = () => box.replaceChildren(h('span', { class: 'art-blank' }, letter));
  const tries = [item.src === 'local' ? local.coverUrl(item.ref) : item.art, item.art2].filter(Boolean);
  const attempt = () => {
    const src = tries.shift();
    if (!src) return blank();
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async' });
    img.onerror = attempt;
    img.src = src;
    box.replaceChildren(img);
  };
  attempt();
  return box;
}

export function clock(s) {
  s = Math.max(0, Math.floor(s || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

export const SOURCE_NAME = { audius: 'Audius', archive: 'Internet Archive', radio: 'Radio', local: 'Mis MP3', youtube: 'YouTube' };

let toastTimer;
export function toast(message, action) {
  const box = document.getElementById('toast');
  const hide = () => { box.classList.remove('on'); try { box.hidePopover?.(); } catch { /* ya oculto */ } };
  box.replaceChildren(h('span', null, message), action ? h('button', { type: 'button', onclick: () => { hide(); action.run(); } }, action.label) : '');
  // Como "popover" queda por encima de los menús abiertos.
  if (box.showPopover) { box.popover = 'manual'; try { box.hidePopover(); } catch { /* nada */ } box.showPopover(); }
  box.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 7000 : 3500);
}

/** Panel inferior. `build(close)` devuelve el contenido. */
export function sheet(title, build) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => d.close();
  d.append(h('header', null, h('h2', null, title), iconButton('close', 'Cerrar', close)), h('div', { class: 'sheet-body' }, build(close)));
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

export function askName(title, value, done) {
  sheet(title, (close) => {
    const input = h('input', { type: 'text', value, maxlength: 80, required: true, 'aria-label': 'Nombre', autofocus: true, placeholder: 'Nombre de la lista' });
    return h('form', { class: 'ask', onsubmit: (e) => { e.preventDefault(); if (!input.value.trim()) return; close(); done(input.value); } }, input, h('button', { class: 'key main' }, 'Guardar'));
  });
}

/** Permite arrastrar filas por su asa, o moverlas con las flechas del teclado. */
export function sortable(listEl, onMove) {
  const rows = () => [...listEl.children];
  listEl.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.grip');
    if (!grip) return;
    e.preventDefault();
    const all = rows();
    const row = grip.closest('li');
    const from = all.indexOf(row);
    const mid = all.map((r) => r.offsetTop + r.offsetHeight / 2);
    const box = listEl.closest('.sheet-body') ?? document.scrollingElement;
    const scroll0 = box.scrollTop;
    let to = from;
    row.classList.add('dragging');
    grip.setPointerCapture(e.pointerId);
    // La fila solo se desplaza a la vista: si se moviera en el documento, el navegador soltaría el dedo.
    const move = ({ clientY: y }) => {
      const edge = box === document.scrollingElement ? { top: 0, bottom: innerHeight - 130 } : box.getBoundingClientRect();
      if (y > edge.bottom - 60) box.scrollTop += 12;
      else if (y < edge.top + 60) box.scrollTop -= 12;
      const dy = y - e.clientY + box.scrollTop - scroll0;
      const center = mid[from] + dy;
      to = mid.filter((m, i) => i !== from && m < center).length;
      all.forEach((r, i) => {
        const shift = i === from ? dy : i > from && i <= to ? -row.offsetHeight : i < from && i >= to ? row.offsetHeight : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      row.classList.remove('dragging');
      for (const r of all) r.style.transform = '';
      if (to !== from) onMove(from, to);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('lostpointercapture', up, { once: true });
  });
  listEl.addEventListener('keydown', (e) => {
    const grip = e.target.closest?.('.grip');
    const dir = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!grip || !dir) return;
    e.preventDefault();
    const from = rows().indexOf(grip.closest('li'));
    const to = from + dir;
    if (to < 0 || to >= rows().length) return;
    const host = listEl.parentElement; // la lista se vuelve a pintar entera
    onMove(from, to);
    requestAnimationFrame(() => host.querySelectorAll('.grip')[to]?.focus());
  });
}
