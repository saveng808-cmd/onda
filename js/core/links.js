// Reconoce de qué plataforma es un enlace de un artista.
import { httpsOnly } from './net.js';

/** En el orden en que se enseñan. */
export const PLATFORMS = {
  youtube: 'YouTube', audius: 'Audius', spotify: 'Spotify', soundcloud: 'SoundCloud', apple: 'Apple Music', bandcamp: 'Bandcamp', deezer: 'Deezer', tidal: 'Tidal', amazon: 'Amazon Music',
  instagram: 'Instagram', tiktok: 'TikTok', x: 'X', facebook: 'Facebook', twitch: 'Twitch', genius: 'Genius', web: 'Web',
};
const HOSTS = [
  [/^(open\.)?spotify\.com$|^spotify\.link$/, 'spotify'], [/^(on\.)?soundcloud\.com$/, 'soundcloud'], [/^(geo\.)?(music|itunes)\.apple\.com$/, 'apple'], [/\.bandcamp\.com$/, 'bandcamp'],
  [/^(link\.)?deezer\.com$|^deezer\.page\.link$/, 'deezer'], [/^(listen\.)?tidal\.com$/, 'tidal'], [/^music\.amazon\.[a-z.]+$/, 'amazon'], [/^instagram\.com$/, 'instagram'],
  [/^(vm\.|vt\.)?tiktok\.com$/, 'tiktok'], [/^(x|twitter)\.com$/, 'x'], [/^facebook\.com$/, 'facebook'], [/^twitch\.tv$/, 'twitch'], [/^genius\.com$/, 'genius'],
];
export const CHANNEL = /^UC[\w-]{22}$/;

/**
 * { p, url } y, si es de YouTube, qué hay detrás: `channel`, `handle`, `list` o `video`.
 * Null si no es un enlace seguro.
 */
export function readLink(text) {
  const raw = String(text).match(/https?:\/\/\S+/)?.[0]?.replace(/^http:/, 'https:') ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(String(text).trim()) ? `https://${String(text).trim()}` : '');
  const safe = httpsOnly(raw);
  if (!safe) return null;
  const u = new URL(safe);
  if (u.username || u.password) return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  const path = u.pathname.replace(/\/+$/, '');
  if (/^(music\.)?youtube\.com$|^youtu\.be$/.test(host)) {
    const yt = (url, extra) => ({ p: 'youtube', url, ...extra });
    const channel = path.match(/^\/(?:channel|browse)\/([\w-]+)/)?.[1];
    if (CHANNEL.test(channel ?? '')) return yt(`https://www.youtube.com/channel/${channel}`, { channel });
    const handle = decodeURIComponent(path).match(/^\/@([\p{L}\p{N}._-]{2,60})/u)?.[1];
    if (handle) return yt(`https://www.youtube.com/@${handle}`, { handle });
    const list = u.searchParams.get('list');
    if (/^(?!WL|LL|LM|RD(?!CLAK))[\w-]{10,60}$/.test(list ?? '')) return yt(`https://www.youtube.com/playlist?list=${list}`, { list });
    const video = host === 'youtu.be' ? path.slice(1) : u.searchParams.get('v') ?? path.match(/^\/(?:shorts|live)\/([\w-]+)/)?.[1];
    if (/^[\w-]{11}$/.test(video ?? '')) return yt(`https://www.youtube.com/watch?v=${video}`, { video });
    return /^\/(user|c)\/[^/]+/.test(path) ? yt(`https://www.youtube.com${path}`) : null;
  }
  if (host === 'audius.co') return /^\/[\w.-]+$/.test(path) ? { p: 'audius', url: `https://audius.co${path}`, handle: path.slice(1) } : null;
  const p = HOSTS.find(([re]) => re.test(host))?.[1] ?? 'web';
  // Lo que va detrás de «?» suele ser seguimiento, salvo en webs sueltas.
  return { p, url: p === 'web' ? u.href : `${u.origin}${path}` };
}

/** ¿Lleva a la página de un artista? Las listas, los discos y las canciones no cuentan. */
export function isArtist(l) {
  if (!l) return false;
  const path = new URL(l.url).pathname;
  if (l.p === 'youtube') return !l.list && !l.video;
  if (l.p === 'audius' || l.p === 'bandcamp') return l.p === 'audius' || /^\/(music)?$/.test(path);
  if (l.p === 'soundcloud') return !l.url.includes('//on.') && /^\/[\w-]+$/.test(path) && !/^\/(discover|search|you|charts|stream)$/.test(path);
  return ['spotify', 'apple', 'deezer', 'tidal'].includes(l.p) && /\/artist\//.test(`${path}/`);
}

/** Un enlace guardado, solo con campos conocidos. */
export function cleanLink(l) {
  const read = readLink(l?.url ?? '');
  if (!read) return null;
  if (read.p === 'youtube' && CHANNEL.test(l.channel ?? '')) read.channel = l.channel;
  if (read.p === 'audius' && /^[\w-]{1,20}$/.test(l.ref ?? '')) read.ref = l.ref;
  return read;
}
