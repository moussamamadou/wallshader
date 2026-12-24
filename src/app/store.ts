import { ARTS } from '../arts';
import { shiftPalette, hexToOklab } from '../engine/color';
import type { ArtDef, Look, Palette } from '../engine/types';

/** Framing is kept per shape of screen, so a phone and a desktop can be composed separately. */
export interface Framing {
  x: number;
  y: number;
  zoom: number;
  turn: number;
  quiet: number;
}
export type Shape = 'tall' | 'wide';
/** What a target is composed as: a phone, a folded phone or upright tablet, an opened one, or a desktop. Each keeps its own crop. */
export type Slot = 'tall' | 'cover' | 'open' | 'wide';
export const SLOTS: Slot[] = ['tall', 'wide', 'cover', 'open'];

/** A screen-shaped piece of the canvas: its centre, its size as a share of the largest that fits, and the canvas aspect it was cut from. */
export interface Crop {
  x: number;
  y: number;
  s: number;
  a: number;
}

export interface Doc {
  art: string;
  seed: number;
  palette: Palette;
  params: Record<string, number>;
  motion: number;
  grain: number;
  framing: Record<Slot, Framing>;
  crop: Partial<Record<Slot, Crop>>;
}

export const NEUTRAL: Framing = { x: 0, y: 0, zoom: 1, turn: 0, quiet: 0 };
export const defOf = (id: string): ArtDef => ARTS.find((a) => a.id === id)!;
export const indexOf = (id: string) => ARTS.findIndex((a) => a.id === id);

export const docFrom = (def: ArtDef, preset = 0): Doc => {
  const p = def.presets[preset];
  return {
    art: def.id,
    seed: p.seed,
    palette: [...p.palette],
    params: Object.fromEntries(def.params.map((d) => [d.id, p.params?.[d.id] ?? d.value])),
    motion: 1,
    grain: p.grain ?? 0.16,
    framing: { tall: { ...NEUTRAL }, wide: { ...NEUTRAL }, cover: { ...NEUTRAL }, open: { ...NEUTRAL } },
    crop: {},
  };
};
export const copyDoc = (d: Doc): Doc => structuredClone(d);
export const shapeOf = (aspect: number): Shape => (aspect < 1 ? 'tall' : 'wide');
export const slotOf = (aspect: number): Slot =>
  aspect < 0.6 ? 'tall' : aspect < 1 ? 'cover' : aspect < 1.5 ? 'open' : 'wide';
export const lookOf = (d: Doc, aspect: number, slot: Slot = shapeOf(aspect)): Look => ({
  art: d.art,
  seed: d.seed,
  palette: d.palette,
  params: d.params,
  motion: d.motion,
  grain: d.grain,
  ...d.framing[slot],
});

/** Where a crop lands on its canvas, for a screen of the given aspect. */
export function cutOf(c: Crop, aspect: number): { x: number; y: number; w: number; h: number } {
  const h = c.s * Math.min(1, c.a / aspect),
    w = (h * aspect) / c.a;
  // The art goes on past the edges of the canvas, so a crop may be larger than the canvas or hang over its side.
  return { x: c.x - w / 2, y: c.y - h / 2, w, h };
}
/** A wide screen cannot be cut from a tall canvas, so it gets a composition of its own. */
export const composedApart = (aspect: number, canvas: number) => aspect >= 1 && canvas < 1;
/** Where a screen starts before anyone has placed it. One much broader than a tall canvas keeps its full height and takes in more at the sides. */
export const startCrop = (aspect: number, canvas: number): Crop => ({
  x: 0.5,
  y: 0.5,
  s: aspect < 1 && aspect > canvas * 1.2 ? aspect / canvas : 1,
  a: canvas,
});
/** The look that fills a screen: what was framed on the canvas, or the separate composition. */
export function lookFor(d: Doc, aspect: number, canvas: number): Look {
  const slot = slotOf(aspect);
  const c = d.crop[slot] ?? startCrop(aspect, canvas);
  if (composedApart(aspect, c.a)) return lookOf(d, aspect, slot);
  return { ...lookOf(d, c.a), quiet: d.framing[slot].quiet, cut: cutOf(c, aspect) };
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

const trim = <T>(a: (T | null)[]) => {
  while (a.length && a[a.length - 1] === null) a.pop();
  return a;
};
const SAME = (f: Framing) => JSON.stringify(f) === JSON.stringify(NEUTRAL);

/** Compact, versioned, URL-safe. Unknown or damaged links fall back to null, never throw. */
export function encodeDoc(d: Doc, phase?: number): string {
  const f = (v: Framing) => [v.x, v.y, v.zoom, v.turn, v.quiet].map(r3);
  const body = [
    1,
    d.art,
    d.seed,
    d.palette.map((c) => c.slice(1)).join(''),
    defOf(d.art).params.map((p) => r3(d.params[p.id])),
    r3(d.motion),
    r3(d.grain),
    f(d.framing.tall),
    f(d.framing.wide),
    phase === undefined ? null : Math.round(phase * 1e5) / 1e5,
    trim(
      SLOTS.map((s) => d.crop[s]).map((c) => (c ? [c.x, c.y, c.s, c.a].map((n) => Math.round(n * 1e4) / 1e4) : null)),
    ),
    trim(SLOTS.slice(2).map((s) => (SAME(d.framing[s]) ? null : f(d.framing[s])))),
  ];
  while (Array.isArray(body[body.length - 1]) && !(body[body.length - 1] as unknown[]).length) body.pop();
  return btoa(JSON.stringify(body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeDoc(s: string): { doc: Doc; phase?: number } | null {
  try {
    const b = JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')));
    const def = ARTS.find((a) => a.id === b[1]);
    if (b[0] !== 1 || !def) return null;
    const num = (v: unknown, lo: number, hi: number, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
    const pal = String(b[3]).match(/[0-9a-f]{6}/gi);
    if (pal?.length !== 5) return null;
    const f = (v: unknown[]): Framing => ({
      x: num(v?.[0], -4, 4, 0),
      y: num(v?.[1], -4, 4, 0),
      zoom: num(v?.[2], 0.35, 4, 1),
      turn: num(v?.[3], -7, 7, 0),
      quiet: num(v?.[4], 0, 1, 0),
    });
    const cut = (v: unknown[]): Crop | undefined =>
      Array.isArray(v)
        ? {
            x: num(v[0], -0.1, 1.1, 0.5),
            y: num(v[1], -0.1, 1.1, 0.5),
            s: num(v[2], 0.2, 2.4, 1),
            a: num(v[3], 0.2, 5, 1.6),
          }
        : undefined;
    const crop: Doc['crop'] = {};
    SLOTS.forEach((s, i) => {
      const c = cut(b[10]?.[i]);
      if (c) crop[s] = c;
    });
    return {
      doc: {
        art: def.id,
        seed: Math.round(num(b[2], 0, 9999, 1)),
        palette: pal.map((c) => '#' + c.toLowerCase()) as Palette,
        params: Object.fromEntries(def.params.map((p, i) => [p.id, num(b[4]?.[i], p.min, p.max, p.value)])),
        motion: num(b[5], 0, 2, 1),
        grain: num(b[6], 0, 1, 0.16),
        framing: { tall: f(b[7]), wide: f(b[8]), cover: f(b[11]?.[0]), open: f(b[11]?.[1]) },
        crop,
      },
      phase: typeof b[9] === 'number' ? num(b[9], 0, 1, 0) : undefined,
    };
  } catch {
    return null;
  }
}

/** Every reachable result should be one you would keep: stay in the safe range, borrow only palettes of the same key. */
export function randomise(d: Doc): Doc {
  const def = defOf(d.art);
  const out = copyDoc(d);
  const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const preset = pick(def.presets);
  out.seed = 1 + Math.floor(Math.random() * 998);
  for (const p of def.params) {
    const centre = preset.params?.[p.id] ?? p.value;
    const span = p.max - p.min;
    const [lo, hi] = p.safe ?? [p.min + span * 0.1, p.max - span * 0.1];
    const bell = (Math.random() + Math.random() + Math.random()) / 1.5 - 1;
    let v = p.id === 'light' ? -Math.PI + Math.random() * Math.PI * 2 : centre + bell * span * 0.42;
    // Special finishes stay special: a control resting at zero usually stays there.
    if (centre === p.min && Math.random() < 0.7) v = centre;
    v = Math.min(Math.max(hi, centre), Math.max(Math.min(lo, centre), v));
    out.params[p.id] = p.step ? Math.round(v / p.step) * p.step : v;
  }
  const key = (p: Palette) => hexToOklab(p[0])[0] > 0.6;
  const roll = Math.random();
  if (roll < 0.35) out.palette = [...preset.palette];
  else if (roll < 0.7) out.palette = shiftPalette(preset.palette, (Math.random() - 0.5) * 5.2, 1);
  else {
    // Palettes travel between pieces only when they run shadow-to-light the same way.
    const pool = ARTS.flatMap((a) => a.presets).filter((p) => key(p.palette) === key(preset.palette));
    out.palette = [...(pool.length ? pick(pool) : preset).palette];
  }
  return out;
}

type Listener = () => void;
const KEY = 'wallshader.favourites.v1';

export class Store {
  /** Last state of each piece, so leaving and returning never loses work. */
  private docs = new Map<string, Doc>();
  private past: Doc[] = [];
  private future: Doc[] = [];
  private listeners = new Set<Listener>();
  current: Doc;
  /** The state undo returns to: whatever was last committed. */
  private committed: Doc;
  favourites: { code: string; name: string }[] = [];

  constructor(start: Doc) {
    this.current = start;
    this.committed = copyDoc(start);
    this.docs.set(start.art, start);
    try {
      this.favourites = JSON.parse(localStorage.getItem(KEY) ?? '[]').filter(
        (f: { code?: string } | null) => f?.code && decodeDoc(f.code),
      );
    } catch {
      /* storage unavailable */
    }
  }
  on(l: Listener) {
    this.listeners.add(l);
  }
  emit() {
    this.listeners.forEach((l) => l());
  }
  docFor(art: string): Doc {
    let d = this.docs.get(art);
    if (!d) {
      d = docFrom(defOf(art));
      this.docs.set(art, d);
    }
    return d;
  }
  get def() {
    return defOf(this.current.art);
  }
  /** Browsing is not an edit, so it does not enter the history. */
  browse(art: string) {
    if (art === this.current.art) return;
    this.current = this.docFor(art);
    this.committed = copyDoc(this.current);
    this.emit();
  }
  /** Replace the working state. Call `commit` when the gesture ends. */
  set(next: Doc) {
    this.current = next;
    this.docs.set(next.art, next);
    this.emit();
  }
  touch() {
    this.emit();
  }
  /** Accept a change the person did not make, such as a first crop, without giving it an undo step. */
  absorb() {
    this.committed = copyDoc(this.current);
    this.emit();
  }
  commit() {
    // Keep the document at the precision a link carries, so a shared piece is the same piece.
    const c = this.current;
    for (const id in c.params) c.params[id] = r3(c.params[id]);
    c.motion = r3(c.motion);
    c.grain = r3(c.grain);
    for (const f of SLOTS.map((s) => c.framing[s]))
      for (const id of ['x', 'y', 'zoom', 'turn', 'quiet'] as const) f[id] = r3(f[id]);
    if (JSON.stringify(this.committed) === JSON.stringify(this.current)) return;
    this.past.push(this.committed);
    if (this.past.length > 120) this.past.shift();
    this.future = [];
    this.committed = copyDoc(this.current);
    this.emit();
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  private jump(from: Doc[], to: Doc[]) {
    const d = from.pop();
    if (!d) return false;
    to.push(copyDoc(this.current));
    this.committed = copyDoc(d);
    this.set(copyDoc(d));
    return true;
  }
  undo() {
    return this.jump(this.past, this.future);
  }
  redo() {
    return this.jump(this.future, this.past);
  }

  /** A held frame is kept with its moment; a moving piece is kept as the piece. */
  isFavourite(phase?: number) {
    const c = encodeDoc(this.current, phase);
    return this.favourites.some((f) => f.code === c);
  }
  toggleFavourite(phase?: number) {
    const code = encodeDoc(this.current, phase);
    const i = this.favourites.findIndex((f) => f.code === code);
    if (i >= 0) this.favourites.splice(i, 1);
    else this.favourites.unshift({ code, name: this.def.name });
    this.keepFavourites();
    return i < 0;
  }
  /** Take one out of the list, and return the way to put it back. */
  dropFavourite(i: number) {
    const [gone] = this.favourites.splice(i, 1);
    this.keepFavourites();
    return () => {
      if (this.favourites.some((f) => f.code === gone.code)) return;
      this.favourites.splice(i, 0, gone);
      this.keepFavourites();
    };
  }
  private keepFavourites() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.favourites.slice(0, 60)));
    } catch {
      /* storage unavailable */
    }
    this.emit();
  }
}
