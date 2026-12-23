// La web se actualiza sola. La app Android no: aquí se mira si hay otra y se avisa.
import { h, icon, logo } from './dom.js';
import { native } from '../core/native.js';
import { getJson } from '../core/net.js';

export const APK = 'https://github.com/saveng808-cmd/onda/releases/latest/download/onda.apk';
const LATEST = 'https://api.github.com/repos/saveng808-cmd/onda/releases/latest';

let latest = null;
async function pending() {
  if (!native.version) return false;
  latest ??= getJson(LATEST).then((r) => Number(/^v1\.(\d+)$/.exec(r.tag_name)?.[1]) || 0);
  try { return await latest > native.version; } catch { latest = null; return false; }
}

export const appCard = (title, text) => h('a', { class: 'get-app', href: APK }, logo(), h('span', { class: 'grow' }, h('b', null, title), h('span', { class: 't2' }, text)), icon('down'));

/** Hueco que se llena solo si hay una app más nueva que la instalada. */
export function updateCard() {
  const box = h('div', { class: 'update', hidden: true });
  const look = async () => {
    if (!await pending()) return;
    box.replaceChildren(appCard('Hay una versión nueva', 'Instálala encima de esta'));
    box.hidden = false;
  };
  look();
  if (!native.version) addEventListener('onda-app', look, { once: true });
  return box;
}
