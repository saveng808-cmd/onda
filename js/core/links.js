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
  if (p === 'web') return { p, url: u.href };
  // El país y el idioma sobran: así el mismo perfil es siempre el mismo enlace.
  const artist = path.match(/\/artist\/(?:[^/]+\/)?(\w+)$/)?.[1];
  if (artist && BASE[p]) return { p, url: `${BASE[p]}/artist/${artist}` };
  return { p, url: `${BASE[p] && !SHORT.test(host) ? BASE[p] : u.origin}${path}` };
}
const SHORT = /^(on\.soundcloud\.com|spotify\.link|link\.deezer\.com|deezer\.page\.link|v[mt]\.tiktok\.com)$/;
const BASE = {
  spotify: 'https://open.spotify.com', soundcloud: 'https://soundcloud.com', apple: 'https://music.apple.com', deezer: 'https://www.deezer.com', tidal: 'https://tidal.com',
  instagram: 'https://www.instagram.com', tiktok: 'https://www.tiktok.com', x: 'https://x.com', facebook: 'https://www.facebook.com', twitch: 'https://www.twitch.tv', genius: 'https://genius.com',
};

const name = (not) => `(?!(${not})([/?#]|$))[\\w.-]+/?([?#].*)?$`;
/** Direcciones que son el perfil de alguien. Las usan la web y la app Android: solo lo que entienden las dos. */
export const PROFILE = {
  youtube: '^https://(www|m|music)\\.youtube\\.com/(channel/UC[\\w-]{22}|@[^/?#]+)',
  audius: `^https://audius\\.co/${name('trending|explore|search|feed|upload|settings|signin|signup')}`,
  spotify: '^https://open\\.spotify\\.com/(intl-[\\w-]+/)?artist/\\w+',
  soundcloud: `^https://(www\\.|m\\.)?soundcloud\\.com/${name('discover|search|you|charts|stream|upload|pages|terms-of-use|signin|login|popular|people|imprint|jobs|mobile|settings|messages|notifications|connect|download|app|apps|feed|library|home')}`,
  apple: '^https://(geo\\.)?music\\.apple\\.com/(\\w\\w/)?artist/',
  bandcamp: '^https://(?!(www|daily|get|blog)\\.)[\\w-]+\\.bandcamp\\.com/?(music/?)?([?#].*)?$',
  deezer: '^https://www\\.deezer\\.com/(\\w\\w/)?artist/\\d+',
  tidal: '^https://(listen\\.)?tidal\\.com/(browse/)?artist/\\d+',
  instagram: `^https://(www\\.)?instagram\\.com/${name('explore|p|reel|reels|accounts|stories|direct|tv|about|legal')}`,
  tiktok: '^https://(www\\.)?tiktok\\.com/@[\\w.-]+/?([?#].*)?$',
  x: `^https://(www\\.|mobile\\.)?(x|twitter)\\.com/${name('home|search|explore|i|intent|hashtag|login|share|tos|privacy')}`,
  facebook: `^https://(www\\.|m\\.)?facebook\\.com/${name('watch|groups|events|login|sharer|sharer.php|share|photo|photo.php|story.php|people|pages|help|policies|marketplace')}`,
  twitch: `^https://(www\\.|m\\.)?twitch\\.tv/${name('directory|videos|p|login|search')}`,
};

/** Las listas que hace YouTube Music con todas las canciones de alguien: su dirección sale al tocar cualquiera en su página. */
export const SONGS = '^https://(www|m|music)\\.youtube\\.com/(watch|playlist)\\?([^#]*&)?list=OLAK5uy_[\\w-]+';
export const isSongs = (l) => /^OLAK5uy_/.test(l?.list ?? '');
/** Los discos y los vídeos usan listas iguales. De su nombre («Top songs», «Album - Futuro», «Videos») sale qué parte es, o '' si están todas. */
export const partOf = (title) => (title === 'Videos' ? 'Vídeos' : title.match(/^\S+ - (.+)$/)?.[1] ?? '');

/** ¿Lleva a la página de un artista? Las listas, los discos y las canciones no cuentan. */
export function isArtist(l) {
  if (!l) return false;
  if (l.p === 'youtube') return !l.list && !l.video;
  return !!PROFILE[l.p] && new RegExp(PROFILE[l.p]).test(l.url);
}

const q = encodeURIComponent;
// Estas piden entrar con una cuenta para buscar: se llega a ellas desde un buscador.
const outside = (word) => ({ url: (n) => `https://duckduckgo.com/?q=${q(`${n} ${word}`)}`, hosts: ['duckduckgo.com'] });
/** Dónde se busca a un artista en cada plataforma y qué webs se pueden abrir mientras. */
export const FINDERS = {
  youtube: { url: (n) => `https://music.youtube.com/search?q=${q(n)}`, hosts: ['youtube.com', 'consent.google.com'] },
  // Su web de móvil y la de ordenador esperan el nombre en sitios distintos.
  spotify: { url: (n, ua = navigator.userAgent) => `https://open.spotify.com/search/${/Mobi|Android/.test(ua) ? `artists/${q(n)}` : `${q(n)}/artists`}`, hosts: ['open.spotify.com'] },
  soundcloud: { url: (n) => `https://m.soundcloud.com/search/people?q=${q(n)}`, hosts: ['soundcloud.com'] },
  instagram: outside('instagram'),
  tiktok: outside('tiktok'),
  bandcamp: { url: (n) => `https://bandcamp.com/search?item_type=b&q=${q(n)}`, hosts: ['bandcamp.com'] },
  deezer: { url: (n) => `https://www.deezer.com/search/${q(n)}/artist`, hosts: ['deezer.com'] },
  tidal: outside('tidal artist'),
  x: outside('twitter x'),
  facebook: outside('facebook'),
  twitch: outside('twitch'),
};

/** El identificador que hay dentro de un perfil: con él se sabe de quién es. */
export function idOf(l) {
  if (l.p === 'youtube') return l.channel ?? null;
  if (l.p === 'bandcamp') return new URL(l.url).hostname.split('.')[0];
  return isArtist(l) ? decodeURIComponent(new URL(l.url).pathname.split('/').filter(Boolean).at(-1)).replace(/^@/, '') : null;
}
/** Un enlace guardado, solo con campos conocidos. */
export function cleanLink(l) {
  const read = readLink(l?.url ?? '');
  if (!read) return null;
  if (read.p === 'youtube' && CHANNEL.test(l.channel ?? '')) read.channel = l.channel;
  if (read.p === 'audius' && /^[\w-]{1,20}$/.test(l.ref ?? '')) read.ref = l.ref;
  if (isSongs(read) && l.part && typeof l.part === 'string') read.part = l.part.slice(0, 100);
  return read;
}
