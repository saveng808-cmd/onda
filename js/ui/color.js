// Colores: el de cada carátula, o uno propio y estable cuando no se puede leer.
import { local } from '../sources/local.js';

const cache = new Map();

export function hue(text) {
  let h = 7;
  for (const c of String(text)) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return h % 360;
}

function rgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
const lum = (c) => c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);

/** El tono más vivo sobre el que el texto blanco se lee bien (contraste de 5 o más). */
export function tone(h, s) {
  let l = 0.44;
  while (l > 0.1 && lum(rgb(h, s, l)) > 0.16) l -= 0.02;
  return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}

export const ownTint = (item) => tone(hue(item.concert ? item.artist || item.title : item.ref || item.title || item.name || ''), 0.5);

function dominant(img) {
  const n = 28;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, n, n);
  const { data } = g.getImageData(0, 0, n, n);
  const bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0, s: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const [r, gr, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
    const max = Math.max(r, gr, b);
    const min = Math.min(r, gr, b);
    const d = max - min;
    const l = (max + min) / 2;
    if (d < 0.08 || l < 0.08 || l > 0.95) continue;
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = ((max === r ? (gr - b) / d + 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4) % 6) * 60;
    const w = d * (1 - Math.abs(l - 0.5));
    const bin = bins[Math.floor(h / 15) % 24];
    bin.w += w; bin.s += s * w;
    bin.x += Math.cos(h * Math.PI / 180) * w; bin.y += Math.sin(h * Math.PI / 180) * w;
  }
  const best = bins.reduce((a, b) => (b.w > a.w ? b : a));
  if (best.w < 4) return tone(240, 0.08); // carátula en blanco y negro
  return tone((Math.atan2(best.y, best.x) * 180 / Math.PI + 360) % 360, Math.min(Math.max(best.s / best.w, 0.3), 0.68));
}

/** Color de fondo para una canción, disco o artista. Nunca falla: si no puede, usa el propio. */
export function tintOf(item) {
  const own = ownTint(item);
  const src = item.src === 'local' ? local.coverUrl(item.ref) : item.art;
  // Internet Archive no deja leer sus imágenes, y los logos de radio son demasiado variados.
  if (!src || item.concert || item.src === 'radio' || src.startsWith('https://archive.org')) return Promise.resolve(own);
  if (!cache.has(src)) {
    cache.set(src, new Promise((ok) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const late = setTimeout(() => ok(own), 6000);
      img.onload = () => { clearTimeout(late); try { ok(dominant(img)); } catch { ok(own); } };
      img.onerror = () => { clearTimeout(late); ok(own); };
      img.src = src;
    }));
    if (cache.size > 300) cache.delete(cache.keys().next().value);
  }
  return cache.get(src);
}
