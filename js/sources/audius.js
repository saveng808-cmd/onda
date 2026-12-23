// Audius: canciones completas publicadas por sus artistas. https://docs.audius.org
import { getJson, httpsOnly } from '../core/net.js';

const API = 'https://api.audius.co/v1';
const call = async (path, params = {}) => {
  const qs = new URLSearchParams({ ...params, app_name: 'Onda' });
  return (await getJson(`${API}${path}?${qs}`)).data ?? [];
};

const link = (path) => (path ? httpsOnly(`https://audius.co${path.startsWith('/') ? '' : '/'}${path}`) : null);

function images(set) {
  const main = httpsOnly(set?.['480x480'] ?? set?.['150x150']);
  let spare = null;
  try {
    if (main && set.mirrors?.[0]) spare = httpsOnly(set.mirrors[0].replace(/\/$/, '') + new URL(main).pathname);
  } catch { /* sin espejo */ }
  return { art: main, art2: spare, artBig: httpsOnly(set?.['1000x1000']) };
}

export function toTrack(t) {
  if (!t?.id || t.is_delete || t.is_unlisted || t.is_stream_gated) return null;
  if (t.is_streamable === false || t.is_available === false || t.access?.stream === false) return null;
  return {
    id: `audius:${t.id}`, src: 'audius', ref: t.id,
    title: t.title, artist: t.user?.name ?? '', artistRef: t.user?.id, verified: t.user?.is_verified === true,
    dur: t.duration || 0, link: link(t.permalink), ...images(t.artwork), artistArt: httpsOnly(t.user?.profile_picture?.['480x480']),
  };
}

const toArtist = (u) => ({ kind: 'artist', ref: u.id, name: u.name || u.handle, count: u.track_count || 0, link: link(u.handle), verified: !!u.is_verified, bio: u.bio || '', ...images(u.profile_picture) });
const toAlbum = (p) => ({
  kind: 'audius-album', ref: p.id, title: p.playlist_name, artist: p.user?.name ?? '', artistRef: p.user?.id,
  note: p.is_album ? 'Álbum' : 'Lista', count: p.track_count ?? 0, link: link(p.permalink), ...images(p.artwork),
});

export const streamUrl = (ref) => `${API}/tracks/${encodeURIComponent(ref)}/stream?app_name=Onda`;

export const audius = {
  search: async (query, limit = 25) => (await call('/tracks/search', { query, limit })).map(toTrack).filter(Boolean),
  searchArtists: async (query, limit = 8) => (await call('/users/search', { query, limit })).filter((u) => u.track_count > 0 && !u.is_deactivated).map(toArtist),
  searchAlbums: async (query, limit = 10) => (await call('/playlists/search', { query, limit })).filter((p) => p.track_count > 0).map(toAlbum),
  trending: async (genre, limit = 30) => (await call('/tracks/trending', { limit, time: 'week', ...(genre && { genre }) })).map(toTrack).filter(Boolean),
  /** Los artistas de una lista de canciones, sin repetir. */
  artistsOf(tracks) {
    const seen = new Map();
    for (const t of tracks) if (t.artistRef && t.artistArt && !seen.has(t.artistRef)) seen.set(t.artistRef, { kind: 'artist', ref: t.artistRef, name: t.artist, art: t.artistArt });
    return [...seen.values()];
  },
  async artist(ref) {
    const id = encodeURIComponent(ref);
    const step = 100;
    const some = (offset) => call(`/users/${id}/tracks`, { limit: step, offset, sort: 'plays' });
    const [user, tracks] = await Promise.all([call(`/users/${id}`), some(0)]);
    // De cien en cien, hasta tenerlas todas.
    for (let page = tracks; page.length === step && tracks.length < 1000;) { page = await some(tracks.length).catch(() => []); tracks.push(...page); }
    return { ...toArtist(Array.isArray(user) ? user[0] : user), tracks: tracks.map(toTrack).filter(Boolean) };
  },
  /** El artista que hay detrás de audius.co/nombre. */
  async byHandle(handle) {
    const d = await call(`/users/handle/${encodeURIComponent(handle)}`);
    const u = Array.isArray(d) ? d[0] : d;
    return u?.id ? toArtist(u) : null;
  },
  async album(ref) {
    const id = encodeURIComponent(ref);
    const [pl, tracks] = await Promise.all([call(`/playlists/${id}`), call(`/playlists/${id}/tracks`)]);
    return { ...toAlbum(Array.isArray(pl) ? pl[0] : pl), tracks: tracks.map(toTrack).filter(Boolean) };
  },
};
