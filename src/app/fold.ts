import gsap from 'gsap';
import type { Rect } from '../engine/engine';

/** One screen of the phone as it is about to be shown: where it stands, its edges in pixels, and what is on it. */
export interface Face {
  rect: Rect;
  bezel: number;
  rim: number;
  picture: HTMLCanvasElement;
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

/**
 * Open or close a folding phone in place. It starts and ends exactly on the rectangles it is given, so the live picture can take over at either end.
 * The right half stays flat. The left half swings about the hinge, carrying the closed screen on its back.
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
  const face = (f: Face, w: number, h: number, left: number, cls = '') => {
    const e = box(`face ${cls}${f.inked ? ' inked' : ''}`, { width: px(w), height: px(h), left: px(left), top: '0' });
    e.innerHTML = f.html;
    e.prepend(f.picture);
    return e;
  };
  const shade = () => box('shade');
  const corners = (r: number, side: 'left' | 'right') => (side === 'left' ? `${r}px 0 0 ${r}px` : `0 ${r}px ${r}px 0`);
  const inside = (side: 'left' | 'right', dark: HTMLElement) => {
    const left = side === 'left',
      pic = left ? open.picture : copy(open.picture);
    return box(
      'leaf',
      { width: px(W), borderRadius: corners(o.r + edge, side) },
      box('black', {
        inset: left ? `${open.rim}px 0 ${open.rim}px ${open.rim}px` : `${open.rim}px ${open.rim}px ${open.rim}px 0`,
        borderRadius: corners(o.r + open.bezel, side),
      }),
      box(
        'pane',
        {
          left: px(left ? edge : 0),
          top: px(edge),
          width: px(half),
          height: px(o.h),
          borderRadius: corners(o.r, side),
        },
        face({ ...open, picture: pic }, o.w, o.h, left ? 0 : -half, 'in'),
      ),
      dark,
    );
  };
  const s = 1 / small,
    hinge = (c.l ?? c.r) * s,
    round = c.r * s;
  const four = (l: number, r: number) => `${l}px ${r}px ${r}px ${l}px`;
  const under = shade(),
    over = shade(),
    front = shade();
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
      face(shut, c.w * s, c.h * s, 0),
    ),
    front,
  );
  const turn = box('turn', { left: px(-W), width: px(W) }, inside('left', over), out);
  const thick = c.h * 0.019 * s;
  const spine = box('spine', {
    left: px(-thick),
    width: px(thick),
    top: px(lip * s),
    bottom: px(lip * s),
    borderRadius: `${thick * 0.7}px 0 0 ${thick * 0.7}px`,
  });
  const rest = inside('right', under),
    tuck = box('tuck', { width: px(W) }, rest);
  const phone = box('phone', { top: px(o.y - edge), height: px(H), left: '0' }, tuck, spine, turn);
  host.replaceChildren(phone);
  host.style.perspectiveOrigin = `${o.x + half}px ${o.y + o.h / 2}px`;
  host.hidden = false;
  const from = { x: c.x - lip, y: c.y + c.h / 2 - (o.y + o.h / 2), s: small },
    to = { x: o.x + half, y: 0, s: 1 };
  const at = { k: opening ? 0 : 1 };
  const draw = () => {
    const { k } = at,
      deg = 180 * (1 - k),
      mix = (a: number, b: number) => a + (b - a) * k;
    phone.style.transform = `translate(${mix(from.x, to.x)}px, ${mix(from.y, to.y)}px) scale(${mix(from.s, to.s)})`;
    turn.style.transform = `rotateY(${deg}deg)`;
    spine.style.opacity = String(Math.max(0, 1 - k * 3));
    // Shut, the lower half's square corners stay tucked behind the rounded ones in front.
    const hid = Math.max(0, 1 - k * 12) * (hinge + lip * s);
    tuck.style.transform = `translateX(${hid}px)`;
    rest.style.transform = `translateX(${-hid}px)`;
    over.style.opacity = String(Math.min(0.6, deg / 150));
    under.style.opacity = String(0.5 * (1 - k));
    front.style.opacity = String(Math.min(0.6, k * 1.2));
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
