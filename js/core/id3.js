// Lee título, artista, álbum y carátula de las etiquetas ID3v2 de un MP3.
const FIELDS = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TT2: 'title', TP1: 'artist', TAL: 'album' };

const u32 = (b, p) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
const syncsafe = (b, p) => (b[p] << 21) | (b[p + 1] << 14) | (b[p + 2] << 7) | b[p + 3];

function decode(bytes, enc) {
  const label = ['windows-1252', 'utf-16le', 'utf-16be', 'utf-8'][enc] ?? 'utf-8';
  let b = bytes;
  let use = label;
  if (enc === 1 && b.length > 1) {
    if (b[0] === 0xfe && b[1] === 0xff) { use = 'utf-16be'; b = b.subarray(2); }
    else if (b[0] === 0xff && b[1] === 0xfe) b = b.subarray(2);
  }
  // En ID3v2.4 puede haber varios valores separados por un carácter nulo.
  return new TextDecoder(use).decode(b).split('\0').filter(Boolean).join(', ').trim();
}

function unsync(b) {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, n);
}

function picture(b, v22) {
  const enc = b[0];
  let p = 1;
  let mime;
  if (v22) {
    mime = String.fromCharCode(b[1], b[2], b[3]) === 'PNG' ? 'image/png' : 'image/jpeg';
    p = 4;
  } else {
    let s = '';
    while (p < b.length && b[p]) s += String.fromCharCode(b[p++]);
    p++;
    mime = /^image\/(png|jpe?g|webp|gif)$/i.test(s) ? s.toLowerCase() : 'image/jpeg';
  }
  p++; // tipo de imagen
  if (enc === 1 || enc === 2) { while (p + 1 < b.length && (b[p] || b[p + 1])) p += 2; p += 2; }
  else { while (p < b.length && b[p]) p++; p++; }
  const data = b.slice(p);
  return data.length > 100 ? new Blob([data], { type: mime }) : null;
}

export async function readTags(file) {
  const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return {};
  const ver = head[3];
  const flags = head[5];
  if (ver < 2 || ver > 4) return {};
  const size = Math.min(syncsafe(head, 6), 16 * 1024 * 1024);
  let b = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
  if (flags & 0x80 && ver < 4) b = unsync(b);

  let p = 0;
  if (flags & 0x40 && ver > 2) p = ver === 3 ? 4 + u32(b, 0) : syncsafe(b, 0);

  const out = {};
  const v22 = ver === 2;
  const headLen = v22 ? 6 : 10;
  while (p + headLen <= b.length && b[p]) {
    const id = String.fromCharCode(...b.subarray(p, p + (v22 ? 3 : 4)));
    const len = v22 ? (b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5] : ver === 4 ? syncsafe(b, p + 4) : u32(b, p + 4);
    const fflags = v22 ? 0 : b[p + 9];
    p += headLen;
    if (!len || p + len > b.length) break;
    let body = b.subarray(p, p + len);
    p += len;
    if (ver === 4) {
      if (fflags & 0x01) body = body.subarray(4); // indicador de longitud
      if (fflags & 0x02) body = unsync(body);
    }
    if (FIELDS[id] && !out[FIELDS[id]]) out[FIELDS[id]] = decode(body.subarray(1), body[0]);
    else if ((id === 'APIC' || id === 'PIC') && !out.cover) out.cover = picture(body, v22);
  }
  return out;
}

/** "01 - Artista - Canción.mp3" → { artist, title } */
export function fromFileName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\s*\d{1,3}\s*[-.)]\s*/, '').trim();
  const cut = base.split(/\s+-\s+/);
  if (cut.length >= 2) return { artist: cut[0].trim(), title: cut.slice(1).join(' - ').trim() };
  return { title: base || name };
}
