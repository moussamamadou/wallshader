import type { Rect } from '../engine/engine';

/** The middle of a cut and its height, as shares of the canvas. */
export interface Cut {
  x: number;
  y: number;
  h: number;
}
/** What a device wears round its glass, in pixels, and how far it is a folding phone: its dark metal, and its spine while it is closed. */
export interface Skin {
  bezel: number;
  rim: number;
  dark: number;
  spine: number;
}
type Shape = Required<Rect>;
/** One device on its way: where it stands, what it is cut from and what it wears. */
export interface Body {
  rect: Shape;
  cut: Cut;
  skin: Skin;
  quiet: number;
}
/**
 * Everything that changes when one screen becomes another. `a` is the only device, or the one behind; `b` stands in front of it. `part` is the
 * piece of the picture that fills the window, `lit` how far `a` stands out from it, and `bare` how far the picture around has given way to the room.
 */
export interface Moment {
  part: Cut;
  a: Body;
  b: Body | null;
  lit: number;
  bare: number;
}

/** Seconds from one device to another. */
export const SHIFT = 0.75;

const K = 7,
  END = 1 - (1 + K) * Math.exp(-K);
/** Gets going at once, does most of its way early and settles without a bounce, like something with weight let go. */
export const settle = (t: number) => (t >= 1 ? 1 : (1 - (1 + K * t) * Math.exp(-K * t)) / END);
/** From 0 to 1 between two points of the way. */
export const ramp = (t: number, from: number, to: number) => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

const mix = <T extends object>(a: T, b: T, k: number): T => {
  const out = {} as Record<string, number>;
  for (const key in a) out[key] = (a[key] as number) + ((b[key] as number) - (a[key] as number)) * k;
  return out as T;
};
const bodyBetween = (a: Body, b: Body, k: number): Body => ({
  rect: mix(a.rect, b.rect, k),
  cut: mix(a.cut, b.cut, k),
  skin: mix(a.skin, b.skin, k),
  quiet: a.quiet + (b.quiet - a.quiet) * k,
});
export const between = (p: Moment, q: Moment, k: number): Moment => ({
  part: mix(p.part, q.part, k),
  a: bodyBetween(p.a, q.a, k),
  b: p.b && q.b ? bodyBetween(p.b, q.b, k) : null,
  lit: p.lit + (q.lit - p.lit) * k,
  bare: p.bare + (q.bare - p.bare) * k,
});

/** The same device a little smaller about its own middle: where one stands before it has come forward. */
export const back = (b: Body, by = 0.94): Body => {
  const { x, y, w, h, r, l } = b.rect;
  return {
    ...b,
    rect: { x: x + (w * (1 - by)) / 2, y: y + (h * (1 - by)) / 2, w: w * by, h: h * by, r: r * by, l: l * by },
    skin: { ...b.skin, bezel: b.skin.bezel * by, rim: b.skin.rim * by },
  };
};
/** The same device below the window. */
export const below = (b: Body, height: number): Body => ({ ...b, rect: { ...b.rect, y: height + 40 } });
