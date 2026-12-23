// Cola de reproducción. No sabe nada de audio ni de pantalla: solo de orden.
let seq = 0;
const newId = () => `q${Date.now().toString(36)}${(seq++).toString(36)}`;

export class Queue {
  constructor(saved = {}, random = Math.random) {
    this.random = random;
    this.items = Array.isArray(saved.items) ? saved.items.filter((e) => e && e.track) : [];
    this.index = this.items.length ? Math.min(Math.max(saved.index ?? 0, 0), this.items.length - 1) : -1;
    this.shuffle = !!saved.shuffle;
    this.context = saved.context?.key ? saved.context : null; // { key, name }: la lista o disco de origen
    this.repeat = ['off', 'all', 'one'].includes(saved.repeat) ? saved.repeat : 'off';
  }

  get current() { return this.items[this.index] ?? null; }
  get upcoming() { return this.items.slice(this.index + 1); }

  /** Sustituye la cola y empieza por la posición `start`. */
  set(tracks, start = 0, context = null) {
    this.context = context;
    this.items = tracks.map((track, pos) => ({ qid: newId(), pos, track }));
    this.index = this.items.length ? Math.min(Math.max(start, 0), this.items.length - 1) : -1;
    if (this.shuffle) this.#mixRest();
    return this.current;
  }

  /** Mezcla lo que no suena y deja la canción actual la primera. */
  #mixRest() {
    if (this.index < 0) return;
    const now = this.items[this.index];
    const rest = this.items.filter((e) => e !== now);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    this.items = [now, ...rest];
    this.index = 0;
  }

  setShuffle(on) {
    if (on === this.shuffle) return;
    this.shuffle = on;
    if (on) return this.#mixRest();
    const now = this.current;
    this.items.sort((a, b) => a.pos - b.pos);
    this.#renumber();
    this.index = now ? this.items.indexOf(now) : -1;
  }

  cycleRepeat() {
    this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat];
    return this.repeat;
  }

  /** `auto` = la canción ha terminado sola (respeta "repetir una"). */
  peekNext({ auto = false } = {}) {
    if (this.index < 0) return -1;
    if (auto && this.repeat === 'one') return this.index;
    if (this.index + 1 < this.items.length) return this.index + 1;
    return this.repeat === 'off' ? -1 : 0;
  }

  next(opts) {
    const i = this.peekNext(opts);
    if (i < 0) return null;
    this.index = i;
    return this.current;
  }

  prev() {
    if (this.index < 0) return null;
    if (this.index > 0) this.index--;
    else if (this.repeat !== 'off') this.index = this.items.length - 1;
    return this.current;
  }

  jump(qid) {
    const i = this.items.findIndex((e) => e.qid === qid);
    if (i < 0) return null;
    this.index = i;
    return this.current;
  }

  addNext(...tracks) {
    const base = this.current?.pos ?? -1;
    const step = 1 / (tracks.length + 1);
    const add = tracks.map((track, i) => ({ qid: newId(), pos: base + step * (i + 1), track }));
    this.items.splice(this.index + 1, 0, ...add);
    if (this.index < 0) this.index = 0;
    if (!this.shuffle) this.#renumber();
  }

  addLast(...tracks) {
    let pos = this.items.reduce((m, e) => Math.max(m, e.pos), -1);
    for (const track of tracks) this.items.push({ qid: newId(), pos: ++pos, track });
    if (this.index < 0 && this.items.length) this.index = 0;
  }

  /** Quita una entrada que no esté sonando. */
  remove(qid) {
    const i = this.items.findIndex((e) => e.qid === qid);
    if (i < 0 || i === this.index) return false;
    this.items.splice(i, 1);
    if (i < this.index) this.index--;
    return true;
  }

  /** Mueve una entrada dentro de lo que queda por sonar. */
  moveUpcoming(from, to) {
    const base = this.index + 1;
    const max = this.items.length - base - 1;
    if (from < 0 || to < 0 || from > max || to > max) return;
    const [e] = this.items.splice(base + from, 1);
    this.items.splice(base + to, 0, e);
    if (!this.shuffle) this.#renumber();
  }

  clearUpcoming() { this.items.length = Math.max(this.index + 1, 0); }

  #renumber() { this.items.forEach((e, i) => { e.pos = i; }); }

  toJSON() {
    return { items: this.items, index: this.index, shuffle: this.shuffle, repeat: this.repeat, context: this.context };
  }
}
