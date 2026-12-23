// Piezas básicas de pantalla. Los textos ajenos entran siempre como texto, nunca como HTML.
import { local } from '../sources/local.js';
import { hue } from './color.js';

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
  home: '<path class="solid" d="M4 10.5 12 4l8 6.5V20h-5.5v-6h-5v6H4z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  library: '<path d="M5 4v16M10 4v16"/><path class="solid" d="m15 5.5 4.5 14.2H15z"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  play: '<path class="fill" d="M8 5v14l11-7z"/>',
  pause: '<path class="fill" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
  next: '<path class="fill" d="M6 6v12l9-6z"/><path d="M17.5 6v12" stroke-width="2.5"/>',
  prev: '<path class="fill" d="M18 6v12l-9-6z"/><path d="M6.5 6v12" stroke-width="2.5"/>',
  shuffle: '<path d="M3 7h3.5c5 0 6 10 11 10H21M3 17h3.5c1.7 0 2.9-1.2 4-2.9M13.5 9.9c1.1-1.7 2.3-2.9 4-2.9H21M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5"/>',
  repeat: '<path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7H20M17.5 4.5 20 7l-2.5 2.5M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H4M6.5 14.5 4 17l2.5 2.5"/>',
  heart: '<path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11-8.5 11z"/>',
  more: '<g class="fill"><circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/></g>',
  down: '<path d="m5 9 7 7 7-7"/>',
  back: '<path d="M20 12H4.5M11 5.5 4.5 12l6.5 6.5"/>',
  check: '<circle class="disc" cx="12" cy="12" r="9.5"/><path class="tick" d="m7.8 12.3 2.8 2.8 5.6-6"/>',
  circle: '<circle cx="12" cy="12" r="8.5"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17.5" cy="5.5" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="m8.3 10.8 7-4M8.3 13.2l7 4"/>',
  tiles: '<path d="M4.5 4.5h5v5h-5zM14.5 4.5h5v5h-5zM4.5 14.5h5v5h-5zM14.5 14.5h5v5h-5z"/>',
  rows: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  order: '<path d="M4 12h16M8.5 7.5 12 4l3.5 3.5M8.5 16.5 12 20l3.5-3.5"/>',
  pin: '<path class="fill" d="m14 3 7 7-3.5 1-3 3 .5 4-2 2-4-4-5.5 5.5L3 21l.5-.5L9 15l-4-4 2-2 4 .5 3-3z"/>',
  queue: '<path d="M4 6h16M4 11h16M4 16h8"/><path class="fill" d="M15 14v7l5.5-3.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  addlist: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8.5v7M8.5 12h7"/>',
  out: '<path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pencil: '<path d="m4 20 1-4L16 5l3 3L8 19z"/>',
  grip: '<path d="M5 9h14M5 15h14"/>',
  sort: '<path d="M8 4v16M4.5 16.5 8 20l3.5-3.5M16 20V4M12.5 7.5 16 4l3.5 3.5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.5-4.5 3.5-7 8-7s7.5 2.5 8 7"/>',
  disc: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.200-5.300L20 9.400M20 4.500v5h-5"/>',
  swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
  import: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  radio: '<path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8"/><circle class="fill" cx="12" cy="12" r="1.5"/>',
  file: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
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

export const iconButton = (name, label, onclick, { class: cls = '', ...props } = {}) => h('button', { type: 'button', class: `ico ${cls}`, 'aria-label': label, title: label, onclick, ...props }, icon(name));
export const eq = () => h('span', { class: 'eq', 'aria-hidden': 'true' }, h('u'), h('u'), h('u'));

/** Portada propia: anillos de sonido sobre un degradado que depende del nombre. */
function rings(seed, { big, small, iconName, plain, h: fixed, cls = '' } = {}) {
  const n = fixed ?? hue(seed);
  const letter = (big || seed || '?').replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase() || '♪';
  return h('span', { class: `rings ${cls}`, vars: { '--h': n, '--x': `${20 + (n * 7) % 90}%`, '--y': n % 3 ? '105%' : '-5%' } },
    iconName ? icon(iconName) : [big && h('b', null, big), small && h('i', null, small), !plain && h('em', { style: big ? null : 'display:grid' }, letter)]);
}

/**
 * Carátula de cualquier cosa. Los conciertos llevan cartel propio (sus imágenes suelen ser
 * la onda de sonido en blanco y negro) y las radios, su logo sobre un fondo.
 * `cover` en el elemento fuerza una portada propia: { big, small, iconName, h }.
 */
export function art(item, cls = '', { large = false } = {}) {
  const box = h('span', { class: `art ${cls}`, 'aria-hidden': 'true' });
  if (item.cover) { box.append(rings(item.cover.big ?? '', item.cover)); return box; }
  const name = item.title || item.name || '';
  if (item.concert) {
    const [place, date] = item.src ? [item.album, ''] : [item.title, item.year];
    box.append(rings(item.artist || name, { big: item.artist || place, small: date }));
    return box;
  }
  const radio = item.src === 'radio';
  const tries = [large && item.artBig, item.src === 'local' ? local.coverUrl(item.ref) : item.art, item.art2].filter(Boolean);
  // La portada propia queda debajo: se ve mientras carga la imagen y si no llega nunca.
  const under = rings(name, name ? {} : { iconName: 'file' });
  box.append(under);
  const attempt = () => {
    const src = tries.shift();
    if (!src) return;
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async' });
    const layer = radio ? h('span', { class: 'station', vars: { '--h': hue(name) } }, img) : img;
    img.onerror = () => { layer.remove(); attempt(); };
    img.onload = () => { layer.classList.add('ready'); };
    img.src = src;
    box.append(layer);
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

/** 4320 → "1 h 12 min" */
export function span(s) {
  const m = Math.round(s / 60);
  return m < 60 ? `${Math.max(m, 1)} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

export const SOURCE_NAME = { audius: 'Audius', archive: 'Internet Archive', radio: 'Radio', local: 'Mis MP3', youtube: 'YouTube', find: 'Por encontrar' };

let toastTimer;
export function toast(message, action) {
  const box = document.getElementById('toast');
  const hide = () => { box.classList.remove('on'); try { box.hidePopover?.(); } catch { /* ya oculto */ } };
  box.replaceChildren(h('span', null, message), action ? h('button', { type: 'button', onclick: () => { hide(); action.run(); } }, action.label) : '');
  // Como "popover" queda por encima de los menús abiertos.
  if (box.showPopover) { box.popover = 'manual'; try { box.hidePopover(); } catch { /* nada */ } box.showPopover(); }
  box.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 7000 : 3000);
}

/** Panel inferior. `build(close)` devuelve el contenido; `item` añade su carátula a la cabecera. */
export function sheet(title, build, { item, sub } = {}) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => d.close();
  d.append(h('header', null, item ? art(item) : '', h('div', { class: 'grow' }, h('h2', null, title), sub ? h('span', { class: 't2' }, sub) : ''), iconButton('close', 'Cerrar', close)), h('div', { class: 'sheet-body' }, build(close)));
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

export function askName(title, value, done, hint = 'Nombre de la lista') {
  sheet(title, (close) => {
    const input = h('input', { type: 'text', value, maxlength: 80, required: true, 'aria-label': 'Nombre', autofocus: true, placeholder: hint });
    return h('form', { class: 'ask', onsubmit: (e) => { e.preventDefault(); if (!input.value.trim()) return; close(); done(input.value); } }, input, h('button', { class: 'btn solid' }, 'Guardar'));
  });
}

/** Deslizar el dedo: `on` = { left, right, down }. El elemento acompaña al gesto. */
export function swipe(el, on, { follow = el } = {}) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const [x, y] = [e.clientX, e.clientY];
    let dx = 0;
    let dy = 0;
    const move = (ev) => {
      dx = ev.clientX - x;
      dy = ev.clientY - y;
      const side = Math.abs(dx) > Math.abs(dy);
      follow.style.transition = 'none';
      follow.style.transform = side && (on.left || on.right) ? `translateX(${dx * 0.7}px)` : !side && on.down && dy > 0 ? `translateY(${dy}px)` : '';
    };
    const end = (ev) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      follow.style.transition = '';
      follow.style.transform = '';
      // Si ha sido un gesto, el toque de debajo no cuenta.
      if (Math.hypot(dx, dy) > 10) addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true, signal: AbortSignal.timeout(60) });
      if (ev.type === 'pointercancel') return;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 56) on[dx < 0 ? 'left' : 'right']?.();
      else if (dy > 90 && dy > Math.abs(dx)) on.down?.();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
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

export const logo = () => h('span', { class: 'logo' }, h('img', { src: 'icons/icon-192.png', alt: '' }));

/** Botón «+» que pasa a ser una marca cuando ya está guardado. */
export function paintSaved(button, on, what = '') {
  button.replaceChildren(icon(on ? 'check' : 'addlist'));
  button.classList.toggle('on', on);
  button.setAttribute('aria-label', on ? `Guardada${what}` : `Guardar${what}`);
}

/** Compartir con el menú del móvil o, si no lo hay, copiando el enlace. */
export async function share(title, url) {
  if (navigator.share) return navigator.share({ title, url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); toast('Enlace copiado'); } catch { toast('No se ha podido copiar el enlace.'); }
}
