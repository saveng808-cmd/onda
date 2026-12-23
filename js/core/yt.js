// Envoltorio del reproductor oficial de YouTube (IFrame API).
// Sus normas: el vídeo siempre a la vista, sin tapar y sin tocar sus anuncios.
let api;
let player;
let ready;
let poll;
let active = false;

const hooks = { status() {}, time() {}, end() {}, error() {} };

function loadApi() {
  api ??= new Promise((ok, no) => {
    if (window.YT?.Player) return ok(window.YT);
    window.onYouTubeIframeAPIReady = () => ok(window.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { api = null; s.remove(); no(new Error('No se puede cargar YouTube.')); };
    document.head.append(s);
  });
  return api;
}

function create(YT, videoId) {
  ready = new Promise((ok, no) => {
    const late = setTimeout(() => no(new Error('YouTube tarda demasiado en responder.')), 15000);
    player = new YT.Player('yt-host', {
      width: '100%', height: '100%', videoId,
      playerVars: { playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: () => { clearTimeout(late); ok(player); },
        onStateChange: (e) => active && onState(e.data),
        onError: (e) => active && hooks.error(e.data),
      },
    });
  });
  ready.catch(() => {});
  return ready;
}

function onState(s) {
  if (s === 0) { stopPolling(); hooks.end(); }
  else if (s === 1) { hooks.status('playing'); startPolling(); }
  else if (s === 2) { stopPolling(); hooks.status('paused'); }
  else if (s === 3) hooks.status('loading');
  else hooks.status('paused', false); // -1 y 5: esperando a que pulses, o con un anuncio
}

function tick() {
  if (player?.getCurrentTime) hooks.time(player.getCurrentTime() || 0, player.getDuration() || 0);
}
function startPolling() { stopPolling(); tick(); poll = setInterval(tick, 500); }
function stopPolling() { clearInterval(poll); }

export const yt = {
  hooks,
  preload: () => { loadApi().catch(() => {}); },

  async load(videoId, at = 0) {
    active = true;
    const YT = await loadApi();
    if (!active) return;
    if (!player) await create(YT, videoId);
    else await ready;
    if (!active) return;
    player.loadVideoById({ videoId, startSeconds: at });
  },
  play: () => player?.playVideo?.(),
  pause: () => player?.pauseVideo?.(),
  seek: (s) => { player?.seekTo?.(s, true); tick(); },
  stop() {
    if (!active) return;
    active = false;
    stopPolling();
    player?.stopVideo?.();
  },
};

/**
 * Identificadores de una lista pública u oculta, sin clave. Los da el propio reproductor de
 * YouTube, que se enseña en `host` mientras tanto. Como mucho, 200 vídeos.
 */
export async function listIds(host, list) {
  const YT = await loadApi();
  const spot = document.createElement('div');
  host.replaceChildren(spot);
  return new Promise((ok, no) => {
    let timer;
    const stop = setTimeout(() => { clearInterval(timer); no(new Error('YouTube no responde ahora mismo.')); }, 20000);
    const p = new YT.Player(spot, {
      width: '100%', height: '100%',
      playerVars: { listType: 'playlist', list, playsinline: 1, rel: 0, origin: location.origin },
      events: {
        // Si la lista no existe o no se puede ver, lo dice enseguida.
        onError: () => { if (!p.getPlaylist?.()?.length) { clearInterval(timer); clearTimeout(stop); no(Object.assign(new Error('YouTube no enseña esa lista.'), { hidden: true })); } },
        onReady: () => {
          timer = setInterval(() => {
            const ids = p.getPlaylist?.();
            if (!ids?.length) return;
            clearInterval(timer);
            clearTimeout(stop);
            ok([...new Set(ids)]);
          }, 300);
        },
      },
    });
  });
}

export function explainYt(code) {
  if (code === 101 || code === 150) return 'Su dueño no deja ver este vídeo fuera de YouTube.';
  if (code === 100) return 'Este vídeo ya no está en YouTube.';
  return 'YouTube no puede reproducir este vídeo.';
}
