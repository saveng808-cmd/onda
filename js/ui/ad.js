// El único anuncio de Onda: la web de su autor. No rastrea ni cuenta nada.
import { h } from './dom.js';

const SITE = 'https://saven.es';
const COVERS = [30, 29, 28, 7, 6];

function logoSaven() {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="ad-logo" viewBox="-4 -1 118 44" aria-hidden="true"><g transform="skewX(-9) translate(5 0)"><g fill="none" stroke="currentColor" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 18.5c-1.8-1.6-4.2-2.5-6.8-2.5C2.8 16 .5 17.8.5 20.6c0 6.4 13 3.4 13 9.6 0 3.2-2.8 5.8-7 5.8-2.9 0-5.4-.9-7.3-2.6"/><circle cx="29" cy="26" r="10"/><path d="M39 16v20"/><path d="M45 16l8 20 8-20"/><path d="M68 26h19c0-5.5-4-10-9.5-10S68 20.5 68 26s4.2 10 9.8 10c3.2 0 5.6-1.2 7.4-3.4"/><path d="M93 36V16m0 9c0-5.5 3.8-9 8.5-9s8.5 3.5 8.5 9v11"/></g><circle cx="29" cy="26" r="4.4" fill="#ff2b2b"/></g></svg>';
  return t.content.firstChild;
}

export const ad = () => h('a', { class: 'ad', href: SITE, target: '_blank', rel: 'noopener', 'aria-label': 'Publicidad: escuchar la música de Saven en saven.es' },
  h('span', { class: 'ad-stage' },
    h('span', { class: 'fan', 'aria-hidden': 'true' }, COVERS.map((n) => h('img', { src: `${SITE}/portadas/w${n}.jpg`, alt: '', decoding: 'async', onerror: (e) => e.target.remove() }))),
    logoSaven(),
    h('span', { class: 'ad-tag' }, 'Publicidad')),
  h('span', { class: 'ad-foot' }, h('span', { class: 'grow' }, h('span', { class: 't1' }, 'Saven'), h('span', { class: 't2' }, 'Canciones que he producido')), h('span', { class: 'btn solid' }, 'Escuchar ahora')));
