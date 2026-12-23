// Prueba la app en el móvil virtual: que la música siga con la pantalla apagada, que pase sola
// a la siguiente canción y que respondan los botones de los auriculares y de la pantalla de bloqueo.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const APP = 'io.github.saveng808cmd.onda';
const ADB = `${process.env.ANDROID_HOME}/platform-tools/adb`;
const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8', maxBuffer: 64e6, timeout: 60000 });
const sh = (cmd) => adb('shell', cmd);
const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
mkdirSync('capturas', { recursive: true });
const shot = (name) => writeFileSync(`capturas/${name}.png`, execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6, timeout: 30000 }));

const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'BIEN ' : 'FALLA'} ${name}${detail === '' ? '' : `: ${detail}`}`);
}
async function until(fn, seconds, every = 1) {
  const end = Date.now() + Math.max(seconds, 20) * 2000; // aunque cada intento tarde, esto se acaba
  for (let t = 0; t < seconds && Date.now() < end; t += every) {
    try { const v = await fn(); if (v) return v; } catch { /* aún no */ }
    await wait(every);
  }
  return null;
}
// Pase lo que pase, el registro del móvil se guarda para poder mirar qué ha fallado.
process.on('exit', () => {
  try { writeFileSync('capturas/registro.txt', adb('logcat', '-d')); shot('9-final'); } catch { /* el móvil no responde */ }
  if (!results.length || results.includes(false) || process.exitCode) {
    try { console.log(sh('logcat -d -v brief "*:E" | grep -iE "onda|chromium|DEBUG|lowmemory|died" | tail -40')); } catch { /* nada */ }
  }
});
// Si lo que ha fallado es el móvil virtual, sale con 3 para que se arranque otro y se repita.
process.on('uncaughtException', (e) => {
  console.log(String(e.stack ?? e).slice(0, 1500));
  let there = false;
  try { there = adb('get-state').trim() === 'device'; } catch { /* no está */ }
  if (!there) { console.log('El móvil virtual se ha apagado'); results.push(false); }
  process.exit(there ? 1 : 3);
});
// Si algo se queda colgado, se corta y se ve por dónde iba.
setTimeout(() => { console.log('FALLA la prueba lleva 8 minutos: se corta'); process.exit(1); }, 8 * 60 * 1000).unref();
const pid = () => sh(`pidof ${APP} || true`).trim();
const launch = () => sh(`am start -W -n ${APP}/.MainActivity`);

/** Al quitar o poner una app, Android lo va contando a las demás, y si se abre antes de que acabe la reinicia. */
const settle = async () => { try { sh('am wait-for-broadcast-idle'); } catch { /* sigue ocupado: ya se ha esperado un minuto */ } await wait(5); };

/** Lo que Android cree que está sonando. */
function session() {
  const block = sh('dumpsys media_session').split(`package=${APP}`)[1] ?? '';
  return {
    state: Number(block.match(/state=PlaybackState \{state=(?:\w+\()?(\d)/)?.[1] ?? 0),
    title: block.match(/description=(.*)/)?.[1] ?? '',
  };
}
/** Abre el panel de notificaciones y dice si se ven el título y el botón. En pausa: con la barra moviéndose no se puede leer. */
async function controlsInSight(name) {
  const title = session().title.slice(0, 12);
  sh('cmd media_session dispatch pause');
  await until(() => session().state === 2, 10);
  sh('cmd statusbar expand-notifications');
  await wait(4);
  const seen = await until(() => {
    // A veces Android no hace caso a la orden de abrirlo: entonces se baja con el dedo.
    if (!/content-desc="(Play|Reproducir)/.test(sh('uiautomator dump /sdcard/panel.xml >/dev/null; cat /sdcard/panel.xml'))) sh('input swipe 540 10 540 1600 250; sleep 2');
    sh('uiautomator dump /sdcard/panel.xml');
    const panel = sh('cat /sdcard/panel.xml');
    return panel.includes(title.replace(/&/g, '&amp;')) && /content-desc="(Play|Reproducir)/.test(panel);
  }, 24, 3);
  shot(name);
  if (!seen) console.log(sh('dumpsys notification --noredact').split('NotificationRecord').find((r) => r.includes(APP))?.slice(0, 1500) ?? 'Android no tiene la notificación');
  sh('cmd statusbar collapse; cmd media_session dispatch play');
  await until(() => session().state === 3 && sounding(), 20);
  return !!seen;
}
/** Lo que de verdad sale por el altavoz. */
function sounding() {
  const uid = sh(`dumpsys package ${APP}`).match(/(?:userId|appId)=(\d+)/)[1];
  return sh('dumpsys audio').split('\n').some((l) => l.includes('AudioPlaybackConfiguration') && l.includes(`u/pid:${uid}/`) && l.includes('state:started'));
}

const ONDA = /^https:\/\/[^/]+\/onda\//;
const OTHER = /^https:\/\/(?!saveng808-cmd\.)/; // la web que se abre por encima de Onda
const open = async (url) => (await (await fetch('http://localhost:9222/json')).json()).find((t) => t.type === 'page' && url.test(t.url));

async function page(url = ONDA) {
  adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid()}`);
  const target = await until(() => open(url), 60);
  if (!target) throw new Error('la web no se ha abierto');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no se puede hablar con la web')); });
  let id = 0;
  const waiting = new Map();
  ws.onclose = () => { for (const w of waiting.values()) w({ result: { exceptionDetails: { exception: { description: 'la web se ha cerrado' } } } }); };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const run = (code) => new Promise((ok, no) => {
    const late = setTimeout(() => no(new Error('la web no contesta')), 60000);
    waiting.set(++id, (m) => { clearTimeout(late); (m.result?.exceptionDetails ? no(new Error(JSON.stringify(m.result.exceptionDetails.exception?.description ?? m.result))) : ok(m.result?.result?.value)); });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, userGesture: true, expression: `(async () => { ${url === ONDA ? "const { player } = await import('/onda/js/core/player.js');" : ''} ${code} })()` } }));
  });
  return { run, close: () => ws.close() };
}

// Dos partes independientes, para repartirlas en dos móviles: "apagada" y "fuentes".
const PART = process.argv[2] ?? 'apagada';

// ---------- 1. La APK que se publica se abre ----------
if (PART === 'fuentes') {
  adb('install', '-r', 'onda.apk');
  launch();
  await wait(15);
  check('la APK final se abre y no se cierra', !!pid());
  shot('1-apk-final');
  adb('uninstall', APP);
  await settle();
}

// ---------- 2. Suena y se conecta con la web ----------
adb('logcat', '-c');
adb('install', '-r', 'onda-prueba.apk');
await settle();
launch();
await until(pid, 20);
let web = await page();
check('la web y la app están conectadas', !!(await until(() => web.run("return document.documentElement.classList.contains('native')"), 30)));
console.log('Navegador:', await web.run('return navigator.userAgent'));
console.log('Márgenes:', await web.run('return document.documentElement.style.cssText'));
if (PART === 'apagada') {
await until(() => web.run("return document.querySelectorAll('.shelf .card[data-tid]').length > 5"), 40);
await wait(4);
shot('2-inicio');
await web.run("location.hash = '#/genero/House'");
await until(() => web.run("return document.querySelectorAll('.page .track').length > 5"), 40);
await web.run("window.log = []; document.addEventListener('visibilitychange', () => log.push([Date.now(), document.visibilityState])); player.on('track', () => log.push([Date.now(), player.state.track.title])); document.querySelector('.page .play').click()");
check('la música empieza', !!(await until(() => web.run("return player.state.status === 'playing' && player.state.time > 1"), 40)));
await wait(3);
shot('3-lista');
check('Android la oye', sounding());
check('hay controles de música', session().state === 3, session().title);
console.log('Foco de audio:', sh('dumpsys audio').split('\n').filter((l) => /source:|-- pack:/.test(l)).join('\n') || 'nadie');
await web.run("document.querySelector('.mini-main').click()");
await wait(3);
shot('4-reproductor');

// ---------- 3. Pantalla apagada, sin cargador y en reposo profundo ----------
await web.run('player.seek(player.state.dur - 35)');
await wait(4);
const before = session().title;
web.close();
sh('locksettings set-pin 1234'); // para que haya pantalla de bloqueo
sh('input keyevent 223');
await wait(3);
check('la pantalla está apagada', /mWakefulness=(Asleep|Dozing)/.test(sh('dumpsys power')));
sh('dumpsys battery unplug; dumpsys deviceidle force-idle');
let cuts = 0;
const titles = new Set();
const SECONDS = 100;
for (let t = 0; t < SECONDS; t += 5) {
  await wait(5);
  const s = session();
  const on = sounding();
  if (!on) cuts++;
  titles.add(s.title);
  console.log(`  ${t + 5} s  ${on ? 'suena' : 'silencio'}  estado ${s.state}  ${s.title}`);
}
check(`suena ${SECONDS} segundos con la pantalla apagada`, cuts <= 1 && sounding(), `${cuts} silencios`);
check('pasa sola a la siguiente canción', titles.size > 1 && session().title !== before);
check('el servicio sigue en primer plano', /isForeground=true/.test(sh(`dumpsys activity services ${APP}`)));

// ---------- 4. Botones con la pantalla apagada ----------
const press = async (key, ok) => { sh(`cmd media_session dispatch ${key}`); return !!(await until(ok, 25)); };
check('pausa desde los auriculares', await press('pause', () => session().state === 2 && !sounding()));
await wait(5);
check('sigue desde los auriculares', await press('play', () => session().state === 3 && sounding()));
const current = session().title;
check('siguiente desde los auriculares', await press('next', () => session().title !== current && sounding()));

// ---------- 5. Pantalla de bloqueo, notificación y vuelta a la app ----------
sh('dumpsys deviceidle unforce; dumpsys battery reset; input keyevent 224');
await wait(4);
shot('5-bloqueo');
sh('locksettings clear --old 1234');
await wait(1);
sh('wm dismiss-keyguard');
await wait(3);
check('los controles se ven en el panel', await controlsInSight('6-notificacion'));
shot('7-de-vuelta');
web = await page();
const back = await web.run('return { status: player.state.status, time: player.state.time, log: window.log }');
check('la app vuelve donde estaba', back.status === 'playing' && Array.isArray(back.log), `${Math.round(back.time)} s`);
console.log('Registro:', JSON.stringify(back.log));

// ---------- 6. Botón de atrás: la música sigue ----------
sh('input keyevent 4');
await wait(2);
check('el primer atrás cierra el reproductor', await web.run("return !document.getElementById('player').classList.contains('on')"));
sh('input keyevent 3');
await wait(8);
check('sigue sonando al salir a la pantalla de inicio', sounding());

} else {
// ---------- 7. Radio e Internet Archive con la pantalla apagada ----------
for (const [name, code] of [
  ['radio', "const { radio } = await import('/onda/js/sources/radio.js'); const r = await radio.top('ES'); player.playFrom([r[0]]); return r.slice(0, 5).map((x) => x.title)"],
  ['concierto', "const { archive } = await import('/onda/js/sources/archive.js'); const d = await archive.item((await archive.concerts(3))[0].ref); player.playFrom(d.tracks); return d.title"],
]) {
  console.log(name, JSON.stringify(await web.run(code)));
  const started = await until(() => web.run("return player.state.status === 'playing' && player.state.time > 0"), 45);
  sh('input keyevent 223');
  await wait(20);
  check(`${name} con la pantalla apagada`, !!started && sounding() && session().state === 3, session().title);
  if (name === 'radio') { sh('input keyevent 224'); await wait(3); shot('8-bloqueo-radio'); }
  sh('input keyevent 224; wm dismiss-keyguard');
  await wait(2);
}

// ---------- Un vídeo y se apaga la pantalla: sigue lo que sí puede sonar ----------
// Aquí YouTube no se deja ver: basta con que la app crea que el vídeo está a punto de sonar.
const VIDEOS = "const { yt } = await import('/onda/js/core/yt.js'); yt.load = async () => {}; const videos = ['SAD!', ...Array.from({ length: 12 }, (_, i) => `No existe ${i}`)].map((t, i) => ({ id: `youtube:prueba${i}`, src: 'youtube', ref: `prueba${i}`, title: `XXXTENTACION - ${t}`, artist: 'XXXTENTACION', dur: 0 }));";
const running = () => /isForeground=true/.test(sh(`dumpsys activity services ${APP}`));
await web.run(`${VIDEOS} const { audius } = await import('/onda/js/sources/audius.js'); player.playFrom([...videos, ...(await audius.trending('House', 5))]);`);
await until(() => !running(), 15);
check('con un vídeo no hay nada en segundo plano', !running() && !sounding());
sh('input keyevent 223');
await wait(20);
check('del vídeo pasa a la siguiente que puede sonar', sounding() && session().state === 3 && running(), session().title);
sh('input keyevent 224; wm dismiss-keyguard');
await wait(2);
check('al volver lo cuenta y deja volver al vídeo', await web.run("return document.getElementById('toast').textContent.includes('Volver') && player.state.track.src === 'audius'"));
shot('8-relevo');
const alive = pid();
await web.run(`${VIDEOS} player.playFrom(videos);`);
await until(() => !running(), 15);
sh('input keyevent 223');
await wait(15);
check('si solo hay vídeos, se queda en pausa', pid() === alive && !sounding() && await web.run("return player.state.status === 'paused' && player.state.track.ref === 'prueba0'"));
sh('input keyevent 224; wm dismiss-keyguard');
check('y al volver no queda nada en segundo plano', !!(await until(() => !running(), 10)) && pid() === alive);
}

// ---------- Cuenta de Google y enlace compartido desde otra app ----------
if (PART === 'fuentes') {
  check('la app dice su versión y ofrece Google', await web.run("const { native } = await import('/onda/js/core/native.js'); return native.google === true && native.version > 0"));
  // Aquí no hay ninguna cuenta: basta con que Google conteste o enseñe su pantalla.
  await web.run("const { native } = await import('/onda/js/core/native.js'); window.entry = ''; native.auth({ ask: true }).then(() => { entry = 'dentro'; }, (e) => { entry = e.message; })");
  let top = '', said = '';
  await until(async () => {
    top = sh('dumpsys activity activities').match(/topResumedActivity=.*/)?.[0] ?? '';
    said = await web.run('return entry');
    return said || /com\.google/.test(top);
  }, 40, 2);
  await wait(3);
  shot('8-google');
  check('entrar con Google responde', !!pid() && (!!said || /com\.google/.test(top)), said || top);
  if (!top.includes(APP)) { sh('input keyevent 4'); await wait(3); launch(); await wait(2); }
  console.log('Al volver sin entrar:', (await web.run('return entry')) || 'sigue esperando');
  // Elegir en otras webs sin salir de la app. Se abren como lo haría una persona y no se leen:
  // el toque se imita cambiando de dirección, que es lo único que mira la app.
  check('la app ofrece buscar en otras webs', await web.run("const { native } = await import('/onda/js/core/native.js'); return native.panel === true"));
  /** Hace como si se tocara un enlace en la web de encima. */
  async function tap(code, name, asks) {
    const other = await page(OTHER);
    await wait(9);
    if (name) shot(name);
    console.log('  abierta:', (await other.run('return location.href')).slice(0, 90));
    if (asks) check(`busca «${asks}» y no otra cosa`, (await other.run("return [...document.querySelectorAll('input')].map((i) => i.value).join('|')")).includes(asks));
    await other.run(`setTimeout(() => { ${code} }, 300)`);
    other.close();
  }
  const gone = () => until(async () => !(await open(OTHER)), 15);
  const search = (code) => web.run(`const c = await import('/onda/js/ui/connect.js'); ${code}; return true`);

  await search("c.searchInside('wallace diosa')");
  check('se abre la web de YouTube dentro', !!(await until(() => open(OTHER), 30)));
  await wait(5);
  sh('input keyevent 4');
  check('atrás vuelve a Onda', !!(await gone()) && !!pid());
  for (const [way, go, id] of [['enlace', "location.href = '/watch?v=M7lc1UVf-VE'", 'M7lc1UVf-VE'], ['sin recargar', "history.pushState({}, '', '/watch?v=GX8Hg6kWQYI')", 'GX8Hg6kWQYI']]) {
    await search("c.searchInside('wallace diosa')");
    await tap(go, way === 'enlace' && '8-youtube');
    const now = await until(() => web.run(`return player.state.track?.id === 'youtube:${id}' && player.state.track.title`), 30);
    check(`un vídeo elegido llega a Onda (${way})`, !!now && !!(await gone()), now || '');
    await wait(3);
    console.log('  reproductor:', await web.run('return player.state.status'));
    await web.run('player.pause()');
  }
  for (const [p, go, want] of [
    ['soundcloud', "history.pushState({}, '', '/rosaliaofficial')", 'https://soundcloud.com/rosaliaofficial'],
    ['instagram', "location.href = 'https://www.instagram.com/rosalia.vt/?hl=es'", 'https://www.instagram.com/rosalia.vt'],
  ]) {
    await search(`window.got = ''; c.pickProfile('Rosalía', '${p}').then((l) => { got = l?.url ?? 'nada'; })`);
    await tap(go, `8-perfil-${p}`, 'Rosalía');
    const got = await until(() => web.run('return got'), 15);
    check(`el perfil de ${p} llega a Onda`, got === want && !!(await gone()), got);
  }
  // Todas las canciones de alguien: se toca una en su página y llega la lista entera.
  await search("window.got = ''; c.pickSongs({ handle: 'saven808' }, 'Saven808').then((l) => { got = l?.list ?? 'nada'; })");
  await until(() => open(OTHER), 30);
  await wait(12);
  shot('8-canciones');
  sh('input tap 400 1226'); // la primera, si la página sale como siempre
  let real = await until(() => web.run('return got'), 10);
  if (!real) { // a veces solo salen discos: se cierra lo que se haya abierto y se toca el primero
    sh('input tap 900 1000; sleep 2; input tap 200 1350');
    real = await until(() => web.run('return got'), 15);
  }
  console.log('  con un toque de verdad:', real || 'no ha acertado');
  if (!real) await tap("history.pushState({}, '', '/watch?v=cefKY5O9t5I&list=OLAK5uy_lVhS_U-Hjq_xlgwkJnjzequu7TzLRM2Ng')", '8-canciones-2');
  const all = await until(() => web.run('return got'), 15);
  check('tocar una canción trae la lista con todas', /^OLAK5uy_/.test(all || '') && !!(await gone()), all || '');
  // El asistente entero: se salta YouTube, se elige Spotify y con ese salen los demás.
  await web.run("for (const d of document.querySelectorAll('dialog[open]')) d.close(); const { store } = await import('/onda/js/core/store.js'); const { editProfile } = await import('/onda/js/ui/profile.js'); const p = store.createProfile('Rosalía'); window.artist = p.id; location.hash = '#/perfil/' + p.id; await new Promise((ok) => setTimeout(ok, 1500)); editProfile(p.id)");
  await wait(4);
  shot('8-perfiles');
  await web.run("document.querySelector('.edit-links .btn.solid').click()");
  await until(() => open(/music\.youtube\.com/), 30);
  await wait(9);
  shot('8-perfil-youtube');
  sh('input tap 990 210'); // Saltar
  check('saltar pasa a la siguiente plataforma', !!(await until(() => open(/open\.spotify\.com/), 20)));
  await tap("history.pushState({}, '', '/intl-es/artist/7ltDVBr6mKbRvohxheJ9h1')", '8-perfil-spotify', 'Rosalía');
  const links = await until(() => web.run("const { store } = await import('/onda/js/core/store.js'); const l = store.profile(artist).links.map((x) => x.p); return l.length > 5 && l.join(' ')"), 60);
  check('con el de Spotify salen los demás perfiles', !!links && !!(await gone()), links || '');
  const songs = await until(() => web.run("const { store } = await import('/onda/js/core/store.js'); return store.profile(artist).videos.length"), 60);
  check('y su música de YouTube', songs > 20, `${songs} vídeos`);
  await wait(3);
  shot('8-perfiles-listos');
  await web.run("document.querySelector('dialog[open]')?.close()");
  await wait(2);
  shot('8-artista');

  sh(`am start -W -n ${APP}/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'`);
  const list = await until(() => web.run("return location.hash.startsWith('#/lista/') && document.querySelectorAll('.page .track').length"), 60);
  check('importa una lista compartida desde YouTube', list > 20, `${list} vídeos`);
  await wait(3);
  shot('8-lista-importada');
}

// ---------- 8. Al quitarla de recientes no queda nada ----------
await web.run('player.pause()');
web.close();
sh(`am force-stop ${APP}`);
await wait(2);
check('al cerrarla se calla', !session().title && !pid());

const crashes = adb('logcat', '-d', '-b', 'crash');
check('sin errores graves', !crashes.includes(APP), crashes.includes(APP) ? crashes.slice(0, 3000) : '');
const bad = results.filter((r) => !r).length;
console.log(bad ? `\n${bad} de ${results.length} fallan` : `\nLas ${results.length} pasan`);
process.exit(bad ? 1 : 0);
