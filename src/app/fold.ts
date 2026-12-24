import gsap from 'gsap';
import type { Rect } from '../engine/engine';

/** One screen of the phone as it is about to be shown: where it stands, its edges in pixels, and what is on it. */
export interface Face {
  rect: Rect;
  bezel: number;
  rim: number;
  picture: HTMLCanvasElement;
  /** The same picture, coarse, reaching past every edge by `BLEED` of its height. It is only ever seen out of focus. */
  wide: HTMLCanvasElement;
  html: string;
  inked: boolean;
}

const box = (cls: string, css: Partial<CSSStyleDeclaration> = {}, ...kids: HTMLElement[]) => {
  const e = document.createElement('div');
  e.className = cls;
  Object.assign(e.style, css);
  e.append(...kids);
  return e;
};
const px = (n: number) => `${n}px`;

export const BLEED = 0.2;
/** The still half reaches this far under the moving one, or the page shows through between their soft edges as a dark line. */
const LAP = 1;
/** How far the eye is from the page. The same as `perspective` on #fold. */
const EYE = 2400;
/** Bands of focus from the hinge out to the free edge: where each starts and is complete, and its share of the blur there. */
const BANDS = [
  [0.12, 0.42, 0.14],
  [0.38, 0.7, 0.45],
  [0.62, 0.95, 1],
] as const;

/** What one leaf shows, and how to hold it still while the leaf swings. */
interface View {
  el: HTMLElement;
  held: HTMLElement[];
  bands: HTMLElement[];
}

/**
 * Open or close a folding phone in place. It starts and ends exactly on the rectangles it is given, so the live picture can take over at either end.
 * The right half stays flat. The left half swings about the hinge, carrying the closed screen on its back.
 *
 * As on the iPhone Duo, what is on the screens does not swing with them. It stays where it is in space and the leaf is a window moving over it, out of
 * focus towards the free edge and sharp at the hinge. The half that lies still and the frame of the phone are always sharp.
 */
export function fold(host: HTMLElement, shut: Face, open: Face, opening: boolean, done: () => void): () => void {
  const o = open.rect,
    c = shut.rect;
  const edge = open.bezel + open.rim,
    half = o.w / 2,
    W = half + edge,
    H = o.h + edge * 2;
  // Closed, the phone is drawn at the closed screen's own scale.
  const lip = shut.bezel + shut.rim,
    small = (c.h + lip * 2) / H;
  /** One screen's content in focus, with bands over it that can be blurred. The hinge is at `hinged` in its pane; `way` points to the free edge. */
  const view = (
    f: Face,
    w: number,
    h: number,
    left: number,
    hinged: [x: number, y: number],
    way: 1 | -1,
    cls = '',
    still = false,
  ): View => {
    const over = h * BLEED;
    const layer = (sharp: boolean) => {
      const face = box(`face ${sharp ? cls : ''}${f.inked ? ' inked' : ''}`, {
        width: px(w),
        height: px(h),
        left: px(over),
        top: px(over),
      });
      face.innerHTML = f.html;
      if (sharp) face.prepend(copy(f.picture));
      return box(
        'layer',
        { left: px(left - over), top: px(-over), width: px(w + over * 2), height: px(h + over * 2) },
        Object.assign(copy(f.wide), { className: 'wide' }),
        face,
      );
    };
    // The bands belong to the leaf and not to the picture, so that the free edge is always the least sharp, however little of the picture it covers.
    const hold = (...on: HTMLElement[]) => {
      const e = box('still', { transformOrigin: `${hinged[0]}px ${hinged[1]}px` }, ...on);
      held.push(e);
      return e;
    };
    const held: HTMLElement[] = [],
      bands: HTMLElement[] = [];
    const base = hold(layer(true));
    const masks = (still ? [] : BANDS).map(([from, to]) => {
      const e = layer(false),
        m = box('band', {}, hold(e));
      m.style.maskImage = `linear-gradient(${way > 0 ? 90 : 270}deg, transparent ${from * 100}%, #000 ${to * 100}%)`;
      bands.push(e);
      return m;
    });
    return { el: box('seen', {}, base, ...masks), held, bands };
  };
  const shade = (way: 1 | -1) => box(`shade ${way > 0 ? 'east' : 'west'}`);
  const corners = (r: number, side: 'left' | 'right') => (side === 'left' ? `${r}px 0 0 ${r}px` : `0 ${r}px ${r}px 0`);
  const inside = (side: 'left' | 'right', seen: View, dark: HTMLElement) => {
    const left = side === 'left';
    return box(
      'leaf',
      { width: px(left ? W : W + LAP), borderRadius: corners(o.r + edge, side) },
      box('black', {
        inset: left ? `${open.rim}px 0 ${open.rim}px ${open.rim}px` : `${open.rim}px ${open.rim}px ${open.rim}px 0`,
        borderRadius: corners(o.r + open.bezel, side),
      }),
      box(
        'pane',
        {
          left: px(left ? edge : 0),
          top: px(edge),
          width: px(left ? half : half + LAP),
          height: px(o.h),
          borderRadius: corners(o.r, side),
        },
        seen.el,
      ),
      dark,
    );
  };
  const s = 1 / small,
    hinge = (c.l ?? c.r) * s,
    round = c.r * s;
  const four = (l: number, r: number) => `${l}px ${r}px ${r}px ${l}px`;
  const under = box('shade even'),
    over = shade(-1),
    front = shade(1);
  const west = view(open, o.w, o.h, 0, [half, o.h / 2], -1, 'in'),
    east = view(open, o.w, o.h, LAP - half, [0, 0], 1, 'in', true),
    cover = view(shut, c.w * s, c.h * s, 0, [-lip * s, H / 2 - lip * s], 1);
  const out = box(
    'leaf out',
    { borderRadius: four(hinge + lip * s, round + lip * s) },
    box('black', { inset: px(shut.rim * s), borderRadius: four(hinge + shut.bezel * s, round + shut.bezel * s) }),
    box(
      'pane',
      {
        left: px(lip * s),
        top: px(lip * s),
        width: px(c.w * s),
        height: px(c.h * s),
        borderRadius: four(hinge, round),
      },
      cover.el,
    ),
    front,
  );
  const inner = inside('left', west, over),
    turn = box('turn', { left: px(-W), width: px(W) }, inner, out);
  const thick = c.h * 0.019 * s;
  const spine = box('spine', {
    left: px(-thick),
    width: px(thick),
    top: px(lip * s),
    bottom: px(lip * s),
    borderRadius: `${thick * 0.7}px 0 0 ${thick * 0.7}px`,
  });
  const rest = inside('right', east, under),
    tuck = box('tuck', { left: px(-LAP), width: px(W + LAP) }, rest);
  const phone = box('phone', { top: px(o.y - edge), height: px(H), left: '0' }, tuck, spine, turn);
  host.replaceChildren(phone);
  host.style.perspectiveOrigin = `${o.x + half}px ${o.y + o.h / 2}px`;
  host.hidden = false;
  const from = { x: c.x - lip, y: c.y + c.h / 2 - (o.y + o.h / 2), s: small },
    to = { x: o.x + half, y: 0, s: 1 };
  const at = { k: opening ? 0 : 1 };
  const most = o.h * 0.075;
  const soften = (v: View, much: number) =>
    v.bands.forEach((e, i) => {
      e.style.visibility = much > 0.004 ? 'visible' : 'hidden';
      e.style.filter = `blur(${(most * much * BANDS[i][2]).toFixed(2)}px)`;
    });
  /**
   * Undo the swing for what is on a leaf: the map of the leaf's plane that puts every point back where it would be seen with the leaf flat.
   * `c` and `n` are how far a point moves along the page and towards the eye for each pixel from the hinge.
   */
  const steady = (v: View, c: number, n: number, x: number, y: number, size: number) => {
    const a = size * c * EYE + x * n,
      b = (size * n) / a;
    const undo = `matrix3d(${(EYE * size) / a}, ${(-y / size) * b}, 0, ${b}, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)`;
    for (const e of v.held) e.style.transform = undo;
  };
  const draw = () => {
    const { k } = at,
      deg = 180 * (1 - k),
      mix = (a: number, b: number) => a + (b - a) * k;
    const x = mix(from.x, to.x),
      y = mix(from.y, to.y),
      size = mix(from.s, to.s),
      c = Math.cos((deg * Math.PI) / 180),
      n = Math.sin((deg * Math.PI) / 180);
    phone.style.transform = `translate(${x}px, ${y}px) scale(${size})`;
    // Edge on, a leaf shows nothing, and only the side towards the eye is drawn.
    const back = deg > 90;
    inner.style.visibility = back || c < 0.02 ? 'hidden' : 'visible';
    out.style.visibility = back && c < -0.02 ? 'visible' : 'hidden';
    if (back && c < -0.02) steady(cover, -c, n, x - to.x, y, size);
    else if (!back && c > 0.02) steady(west, c, -n, x - to.x, y, size);
    soften(back ? cover : west, Math.min(1, n * 1.3));
    soften(back ? west : cover, 0);
    turn.style.transform = `rotateY(${deg}deg)`;
    spine.style.opacity = String(Math.max(0, 1 - k * 3));
    // Shut, the lower half's square corners stay tucked behind the rounded ones in front.
    const hid = Math.max(back ? LAP * 3 : 0, (1 - k * 12) * (hinge + lip * s));
    tuck.style.transform = `translateX(${hid}px)`;
    rest.style.transform = `translateX(${-hid}px)`;
    over.style.opacity = String(Math.min(0.75, deg / 110));
    under.style.opacity = String(0.4 * (1 - k));
    front.style.opacity = String(Math.min(0.75, k * 1.4));
  };
  draw();
  const end = () => {
    tween.kill();
    host.hidden = true;
    host.replaceChildren();
  };
  const tween = gsap.to(at, {
    k: opening ? 1 : 0,
    duration: 1.1,
    ease: 'power2.inOut',
    onUpdate: draw,
    onComplete: done,
  });
  return end;
}

function copy(c: HTMLCanvasElement) {
  const n = document.createElement('canvas');
  n.width = c.width;
  n.height = c.height;
  n.getContext('2d')!.drawImage(c, 0, 0);
  return n;
}
