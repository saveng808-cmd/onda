// Tu cuenta de Google, para leer tus listas y buscar en YouTube sin claves (en la app Android).
// El permiso es solo de lectura, dura una hora y no se guarda: la app pide otro en silencio.
import { native } from './native.js';
import { store } from './store.js';

let token = '';
let at = 0;

const WHY = {
  network: 'No hay conexión con Google.',
  unregistered: 'Google todavía no conoce esta app. Falta registrarla una vez.',
  login: 'Vuelve a entrar con tu cuenta de Google.',
};
const explain = (e) => Object.assign(new Error(WHY[e.message] ?? 'Google no ha dejado entrar. Prueba otra vez.'), { cancelled: e.message === 'cancel', unregistered: e.message === 'unregistered' });

async function get(opts) {
  try { token = await native.auth(opts); at = Date.now(); return token; } catch (e) {
    if (e.message === 'login' && !opts?.ask) store.set('google', false);
    throw explain(e);
  }
}

// Onda no está registrada en Google, y sin eso rechaza a todas las cuentas. Con true vuelve el botón.
const REGISTERED = false;

export const account = {
  get can() { return REGISTERED && native.google; },
  get on() { return account.can && store.settings.google === true; },

  async signIn() {
    await get({ ask: true });
    store.set('google', true);
  },
  /** Permiso en vigor. `renew` lo cambia por otro: Google ha rechazado el que había. */
  async token(renew = false) {
    if (token && !renew && Date.now() - at < 50 * 60 * 1000) return token;
    return get({ old: token });
  },
  /** Olvida la cuenta y le retira el permiso también en Google. */
  async signOut() {
    const old = token || await native.auth().catch(() => '');
    token = '';
    store.set('google', false);
    if (old) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: old }) }).catch(() => {});
  },
};
