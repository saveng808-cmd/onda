// Peticiones JSON con límite de tiempo y una caché corta en memoria.
const cache = new Map();
const TTL = 10 * 60 * 1000;

export async function getJson(url, { timeout = 12000, fresh = false, headers } = {}) {
  const hit = cache.get(url);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.data;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.body = await res.json().catch(() => null);
      throw err;
    }
    const data = await res.json();
    cache.set(url, { at: Date.now(), data });
    if (cache.size > 120) cache.delete(cache.keys().next().value);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** Solo deja pasar direcciones https; todo lo demás se descarta. */
export function httpsOnly(url) {
  if (typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}
