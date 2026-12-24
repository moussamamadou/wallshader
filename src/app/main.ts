import gsap from 'gsap';
import { ARTS } from '../arts';
import { contrast, luminance, mixHex, shiftPalette, toLinear } from '../engine/color';
import { Engine, type Rect } from '../engine/engine';
import type { ArtDef, Look, Palette } from '../engine/types';
import {
  clockOf,
  DEVICES,
  overlayHTML,
  shapeOfDevice,
  slotOfDevice,
  zoneOf,
  type Device,
  type Overlay,
} from './devices';
import { Dial, TALL, type Scale } from './dial';
import type { Container, Progress, StillType } from './exporter';
import { groupsOf } from './groups';
import { PORTRAIT, tryMove } from './moves';
import { reel } from './reel';
import { Gauge } from './gauge';
import { Rim, type Edge } from './rim';
import { Sound } from './sound';
import { Stage, toneBetween, toneOf, wrap, type Layout } from './stage';
import { fold, type Face } from './fold';
import { win } from './win';
import {
  composedApart,
  copyDoc,
  cutOf,
  decodeDoc,
  docFrom,
  encodeDoc,
  indexOf,
  lookFor,
  lookOf,
  randomise,
  shapeOf,
  Store,
  type Crop,
  type Doc,
  type Shape,
  SLOTS,
  startCrop,
} from './store';

type Mode = 'explore' | 'create' | 'frame' | 'export' | 'kept';
type Group = 'shape' | 'colour' | 'fine';
const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;
/** Writing the same words again would still lay them out again. */
const write = (el: Element, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const body = document.body;
const small = () => win.w <= 820;
/** The canvas is always the whole window, whatever is laid over it. */
const canvas = () => win.w / win.h;

/** Crops belong to the canvas they were cut from. On another canvas they are re-cut around the same centre, or dropped. */
function adopt(d: Doc): Doc {
  for (const slot of SLOTS) {
    const c = d.crop[slot];
    if (!c) continue;
    if (shapeOf(c.a) === shapeOf(canvas())) c.a = canvas();
    else delete d.crop[slot];
  }
  return d;
}

const incoming = decodeDoc(new URLSearchParams(location.hash.slice(1)).get('w') ?? '');
const store = new Store(incoming ? adopt(incoming.doc) : docFrom(ARTS[0]));
const sound = new Sound();
const art = $<HTMLCanvasElement>('#art');
const engine = new Engine(art, ARTS);

const device = (id: string) => DEVICES.find((d) => d.id === id)!;
/** The screen in front of the person, so the first size offered is the one they need. */
function ownScreen(): Device {
  const dpr = devicePixelRatio || 1,
    w = screen.width * dpr,
    h = screen.height * dpr;
  const touch = matchMedia('(pointer: coarse)').matches,
    short = Math.min(screen.width, screen.height),
    long = Math.max(screen.width, screen.height);
  // No other iPhone has a screen this broad. Which of its two is showing is told by the size.
  if (touch && /iPhone/.test(navigator.userAgent) && short / long > 0.62)
    return device(short > 550 ? 'duo-open' : 'duo');
  const d = device(
    touch && short < 600
      ? /iPhone/.test(navigator.userAgent)
        ? 'iphone'
        : 'android'
      : touch
        ? 'tablet'
        : w / h > 2
          ? 'wide'
          : 'desktop',
  );
  const miss = (s: { w: number; h: number }) =>
    Math.abs(Math.log((s.w * s.h) / (w * h))) + Math.abs(Math.log(s.w / s.h / (w / h))) * 4;
  const best = [...d.sizes].sort((a, b) => miss(a) - miss(b))[0];
  d.w = best.w;
  d.h = best.h;
  return d;
}
const own = ownScreen();
const phoneFor = () => (own.kind === 'android' ? own : device('iphone'));

const app = {
  mode: 'explore' as Mode,
  /** Where closing the preview or the save panel leads. */
  from: 'explore' as Mode,
  device: own,
  /** False until a target has been chosen by previewing or picking one. */
  aimed: false,
  view: 'lock' as Overlay,
  pair: false,
  group: 'shape' as Group,
  /** On a held frame the ring measures time, unless the person went back to the collection. */
  browsing: true,
  turned: false,
  kind: 'still' as 'still' | 'loop' | 'live',
  still: 'image/png' as StillType,
  container: 'mp4' as Container,
  seconds: 10,
  fps: 30,
  clipScale: 1080,
  saved: null as string | null,
  zen: false,
};
const sizeName = (d: Device) => d.sizes.find((s) => s.w === d.w && s.h === d.h)?.name ?? 'Custom';

/* ---------- Boot ---------- */

async function boot() {
  try {
    await engine.init(new URLSearchParams(location.search).has('gl'));
  } catch (err) {
    console.error(err);
    body.classList.remove('boot');
    $('main').innerHTML =
      '<div class="stop"><div><h2>This browser cannot draw Wallshader</h2><p>It needs WebGPU or WebGL 2. Try a current version of Chrome, Edge, Safari or Firefox, and check that hardware acceleration is on.</p></div></div>';
    return;
  }
  // A lost graphics device cannot be revived in place. Reopen once on WebGL 2, with the artwork intact.
  (engine.renderer as any).onDeviceLost = (info: unknown) => {
    console.warn('Graphics device lost', info);
    if (sessionStorage.getItem('wallshader.lost')) return;
    try {
      sessionStorage.setItem('wallshader.lost', '1');
    } catch {
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('gl', '');
    url.hash = `w=${encodeDoc(store.current)}`;
    location.replace(url);
  };
  const stage = new Stage(engine, store, sound, indexOf(store.current.art));
  const gauge = new Gauge($<HTMLCanvasElement>('#gauge'));
  const rim = new Rim($<HTMLCanvasElement>('#rim'));
  const dial = new Dial(
    $<HTMLCanvasElement>('#dial'),
    () => stage.layout,
    () => wake(),
  );
  stage.sunk = () => dial.drop();
  stage.geared = () => pieces.pitch;
  if (incoming?.phase !== undefined) {
    stage.phase = incoming.phase;
    stage.stop();
    app.browsing = false;
  }

  /* ---------- Layout ---------- */

  const hump = () => (small() ? 152 : 160);
  const PANEL = 360;
  const aside = () => (small() || app.mode === 'explore' || app.mode === 'frame' ? 0 : PANEL);
  const aspectOf = (d: Device) => d.w / d.h;
  const framing = () => app.mode === 'frame' || app.mode === 'export';
  /** A folding phone also saves two files, but it is one object: it is shown closed or open, never as two phones. */
  const pairOn = () => app.pair && app.mode === 'export' && app.device.kind !== 'duo';
  const pairPhone = () => (app.device.kind === 'android' ? app.device : phoneFor());
  /** Two screens saved together, the broad one first: the two halves of a folding phone, or a desktop and a phone. */
  const pairOf = (): [Device, Device] =>
    app.device.kind === 'duo' ? [device('duo-open'), device('duo')] : [device('desktop'), pairPhone()];
  /** Previewing happens on the canvas itself, with the rest of the picture grey around the screen. One too broad for an upright window is shown as an object in the room. */
  const onCanvas = () =>
    app.mode === 'frame' &&
    (canvas() >= 1 ||
      (app.device.kind !== 'duo' && shapeOfDevice(app.device) === 'tall' && aspectOf(app.device) < canvas() * 1.2));
  /** The free part of the window, between the header and the dial or sheet. */
  const zone = () => {
    const top = small() ? (app.mode === 'frame' ? 76 : 64) : 76;
    const foot =
      small() && app.mode === 'export'
        ? Math.round(win.h * 0.5) + 14
        : hump() + (small() && app.mode === 'frame' ? 216 : 14);
    // The preview's own controls stand to the left of a wide screen.
    const left = !small() && app.mode === 'frame' ? 320 : 0;
    // A folding phone keeps room below it for the button that opens and closes it.
    return { x: left, y: top, w: win.w - aside() - left, h: win.h - top - foot - (app.device.kind === 'duo' ? 72 : 0) };
  };
  const fit = (area: { x: number; y: number; w: number; h: number }, aspect: number, share = 1): Rect => {
    let w = area.w * share,
      h = w / aspect;
    if (h > area.h * share) {
      h = area.h * share;
      w = h * aspect;
    }
    return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h, r: 0 };
  };

  function target(d = app.device): Layout {
    const W = win.w,
      H = win.h;
    // The ring keeps its place when a panel opens, so the hand never has to follow Play. The panel covers the far end of it.
    const cx = Math.min(W / 2, W - aside() - 176);
    const R = small() ? Math.max(430, W * 1.05) : clamp(W * 0.62, 640, 1200);
    const cy = H + R - hump();
    if (!framing() || onCanvas()) return { x: 0, y: 0, w: W, h: H, r: 0, l: 0, cx, cy, R };
    return { ...stood(d), cx, cy, R };
  }
  /** A screen as large as the free part of the window allows. */
  function stood(d: Device): Rect & { l: number } {
    const a = zone(),
      pad = small() ? 18 : 48;
    const r = fit({ x: a.x + pad, y: a.y, w: a.w - pad * 2, h: a.h }, aspectOf(d), d.kind === 'duo' ? 0.95 : 0.97),
      side = Math.min(r.w, r.h);
    return { ...r, r: d.corner * side, l: (d.hinge ?? d.corner) * side };
  }
  function pairRects(): { a: Rect; b: Rect } {
    const a = zone();
    const pad = small() ? 14 : 48;
    const area = { x: a.x + pad, y: a.y, w: a.w - pad * 2, h: a.h };
    const [desk, phone] = pairOf();
    const d = fit(area, aspectOf(desk), 0.96);
    const ph = Math.min(area.h * 0.94, d.h * (small() ? 1.02 : 0.9)),
      pw = ph * aspectOf(phone);
    // The phone stands in front, overlapping the corner of the desktop.
    const wide = d.w + pw * 0.42;
    const k = Math.min(1, area.w / wide);
    d.w *= k;
    d.h *= k;
    const w2 = pw * k,
      h2 = ph * k;
    d.x = area.x + (area.w - (d.w + w2 * 0.42)) / 2;
    d.y = area.y + (area.h - d.h) / 2 - h2 * 0.03;
    d.r = desk.corner * Math.min(d.w, d.h);
    return { a: d, b: { x: d.x + d.w - w2 * 0.58, y: d.y + d.h - h2 * 0.94, w: w2, h: h2, r: phone.corner * w2 } };
  }

  /* ---------- What each screen is cut from ---------- */

  const cropFor = (d: Device): Crop => store.current.crop[slotOfDevice(d)] ?? startCrop(aspectOf(d), canvas());
  /** Keep a crop somewhere worth being. */
  function settleCrop(c: Crop): Crop {
    // The art goes on past the edges of the canvas, so any screen may be moved over them, or step back to take in more.
    return { a: canvas(), s: clamp(c.s, 0.3, 2.4), x: clamp(c.x, -0.1, 1.1), y: clamp(c.y, -0.1, 1.1) };
  }
  const cropRect = (d: Device): Rect => {
    const W = win.w,
      H = win.h;
    if (canvas() >= 1) {
      // The screen stands still, as large as fits, and the picture moves behind it. A phone stands over the dial.
      if (d.kind === 'duo' || shapeOfDevice(d) === 'wide') return stood(d);
      const y = 76,
        h = H - y - hump() - 14,
        w = h * aspectOf(d);
      return { x: Math.max((W - w) / 2, small() ? 0 : 346), y, w, h, r: d.corner * w };
    }
    const b = cutOf(cropFor(d), aspectOf(d));
    return { x: b.x * W, y: b.y * H, w: b.w * W, h: b.h * H, r: d.corner * b.w * W };
  };
  /** First time a phone is laid over a wide canvas, start at the place chosen for this piece, moved only as far as the clock needs. */
  async function firstCrop(d: Device) {
    const doc = store.current,
      slot = slotOfDevice(d);
    // An opened phone starts at the closed one's framing and only gains width, so the picture stays put as it unfolds.
    if (doc.crop[slot] || (shapeOfDevice(d) === 'wide' && d.kind !== 'duo') || canvas() < 1) return;
    const z = zoneOf(d),
      [x, y, h] = PORTRAIT[doc.art] ?? [0.5, 0.5, 1];
    let best = { score: -Infinity, c: settleCrop({ x, y, s: h, a: canvas() }) };
    const began = performance.now();
    for (const by of [0, 0.03, -0.03, 0.06, -0.06, 0.1, -0.1]) {
      const c = settleCrop({ x: x + by, y, s: h, a: canvas() });
      const px = await engine.sample(
        { ...lookOf(doc, canvas()), quiet: 0, cut: cutOf(c, aspectOf(d)) },
        stage.phase,
        d.w,
        d.h,
        z,
      );
      const rest = stats(px, 0, 1, 0.34, 0.92);
      const score =
        Math.min(reading(px, clockOf(d, 'lock')).best, 4.5) +
        (Math.sqrt(rest.hi) - Math.sqrt(rest.lo)) * 2 -
        Math.abs(by) * 14;
      if (score > best.score) best = { score, c };
      // A slow graphics chip gets the chosen place rather than a wait.
      if (performance.now() - began > 300) break;
    }
    if (store.current !== doc) return;
    store.commit();
    doc.crop[slot] = best.c;
    store.absorb();
  }
  /** The part of the canvas shown in the main rectangle: its centre and height. Everything when nothing is framed. */
  const part = { x: 0.5, y: 0.5, h: 1 };
  const partFor = () => {
    if (onCanvas() && canvas() >= 1) {
      // Fit the picture to the screen, and let the rest of it fill the window behind.
      const b = cutOf(cropFor(app.device), aspectOf(app.device)),
        p = cropRect(app.device),
        k = b.h / p.h;
      return {
        x: b.x + b.w / 2 + ((win.w / 2 - p.x - p.w / 2) * k) / canvas(),
        y: b.y + b.h / 2 + (win.h / 2 - p.y - p.h / 2) * k,
        h: k * win.h,
      };
    }
    if (!framing() || onCanvas() || composedApart(aspectOf(app.device), canvas())) return { x: 0.5, y: 0.5, h: 1 };
    const b = cutOf(cropFor(app.device), aspectOf(app.device));
    return { x: b.x + b.w / 2, y: b.y + b.h / 2, h: b.h };
  };
  const quietOf = (d: Doc) => (framing() ? d.framing[slotOfDevice(app.device)].quiet : 0);
  stage.look = (doc, r): { look: Look; zone: [number, number, number] } => {
    doc = shown(doc);
    const asp = r.w / r.h,
      A = canvas();
    if (stage.pair) return { look: lookFor(doc, asp, A), zone: stage.zones[shapeOf(asp)] };
    if (framing() && composedApart(aspectOf(app.device), A))
      return { look: lookOf(doc, asp, slotOfDevice(app.device)), zone: stage.zones.wide };
    const look = { ...lookOf(doc, A), quiet: quietOf(doc) };
    if (onCanvas()) {
      const p = cropRect(app.device),
        z = stage.zones[shapeOfDevice(app.device)],
        H = win.h;
      if (canvas() >= 1) look.cut = { x: part.x - part.h / 2, y: part.y - part.h / 2, w: part.h, h: part.h };
      return { look, zone: [(p.y + z[0] * p.h) / H, (z[1] * p.h) / H, 0] };
    }
    const w = (part.h * asp) / A;
    if (part.h < 0.9999 || Math.abs(w - 1) > 1e-3)
      look.cut = { x: part.x - w / 2, y: part.y - part.h / 2, w, h: part.h };
    return { look, zone: stage.zones[shapeOfDevice(app.device)] };
  };

  /** An edit being looked at before it is chosen. Nothing is stored until it is. */
  let trial: { doc: Doc; k: number } | null = null;
  const shown = (doc: Doc) =>
    trial && trial.doc.art === doc.art && app.mode === 'create' ? between(doc, trial.doc, trial.k) : doc;
  function tryOn(to: Doc | null) {
    if (!to) {
      if (!trial) return;
      const t = trial;
      gsap.killTweensOf(t);
      gsap.to(t, {
        k: 0,
        duration: stage.reduced ? 0 : 0.2,
        onUpdate: () => stage.poke(),
        onComplete: () => {
          if (trial === t) trial = null;
          stage.poke();
        },
      });
      return;
    }
    if (pending || job) return;
    if (trial) gsap.killTweensOf(trial);
    const t = (trial = { doc: to, k: 0 });
    gsap.to(t, {
      k: 1,
      duration: stage.reduced ? 0 : 0.35,
      delay: stage.reduced ? 0 : 0.08,
      ease: 'power2.out',
      onUpdate: () => stage.poke(),
    });
  }

  let moving: gsap.core.Tween | undefined;
  /** Where the screens will stand once the layout has finished moving. */
  let bound: Rect[] | null = null;
  /** The previewed screen while it changes from one device to another. */
  let stand: (Rect & { l: number }) | null = null;
  const square = (r: Rect) => ({ x: r.x, y: r.y, w: r.w, h: r.h, r: r.r, l: r.l ?? r.r });
  function relayout(animate = true) {
    landFold();
    const t = target();
    const pair = pairOn();
    const time = animate && !stage.reduced ? 0.85 : 0;
    if (pair) {
      const p = pairRects();
      if (!stage.pair) {
        const from: Rect = { ...stage.layout };
        stage.pair = { a: { x: from.x, y: from.y, w: from.w, h: from.h, r: from.r }, b: { ...p.b, y: p.b.y + 60 } };
        stage.pairFade.v = 0;
      }
      const now = stage.pair;
      gsap.killTweensOf([now.a, now.b, stage.pairFade]);
      gsap.to(now.a, { ...p.a, duration: time, ease: 'expo.inOut' });
      gsap.to(now.b, { ...p.b, duration: time, delay: time * 0.35, ease: 'expo.out' });
      gsap.to(stage.pairFade, { v: 1, duration: time * 0.5, delay: time * 0.4 });
      Object.assign(t, p.a);
      bound = [p.a, p.b];
    } else if (stage.pair) {
      gsap.killTweensOf([stage.pair.a, stage.pair.b, stage.pairFade]);
      Object.assign(stage.layout, stage.pair.a);
      stage.pair = null;
    }
    if (!pair) bound = [onCanvas() ? cropRect(app.device) : t];
    if (!time) bound = null;
    gsap.killTweensOf(stage.dim);
    if (stand) gsap.killTweensOf(stand);
    const goal = onCanvas() ? square(cropRect(app.device)) : null,
      was = stand ?? (stage.dim.v ? square(stage.focus) : null);
    stand = null;
    if (goal && was && time && Object.entries(was).some(([k, v]) => Math.abs(v - goal[k as keyof typeof goal]) > 0.5)) {
      const s = (stand = was);
      gsap.to(s, {
        ...goal,
        duration: time,
        ease: 'expo.inOut',
        onComplete: () => {
          if (stand === s) stand = null;
        },
      });
    }
    gsap.to(stage.dim, {
      v: goal ? 1 : 0,
      duration: time ? 0.5 : 0,
      ease: 'power1.inOut',
      onUpdate: () => stage.poke(),
    });
    moving?.kill();
    gsap.killTweensOf(part);
    gsap.to(part, { ...partFor(), duration: time, ease: 'expo.inOut' });
    moving = gsap.to(stage.layout, {
      ...t,
      duration: time,
      ease: 'expo.inOut',
      onUpdate: () => {
        stage.poke();
        place();
      },
      onComplete: () => {
        stage.poke();
        if (!pair) bound = null;
        place();
        judgeSoon();
        const mine = bound;
        if (pair)
          setTimeout(() => {
            if (bound === mine) {
              bound = null;
              place();
            }
          }, 400);
      },
    });
    if (!animate) place();
    screens();
  }

  let aparted = false;
  /** A rounded hole in an endless sheet, as a clip path. */
  const holeIn = (r: { w: number; h: number }, p: Rect, g: number) => {
    const x = p.x - g,
      y = p.y - g,
      w = p.w + g * 2,
      h = p.h + g * 2,
      c = p.r + g;
    return `path(evenodd, "M-60 -60H${r.w + 60}V${r.h + 60}H-60ZM${x + c} ${y}h${w - 2 * c}a${c} ${c} 0 0 1 ${c} ${c}v${h - 2 * c}a${c} ${c} 0 0 1 ${-c} ${c}h${2 * c - w}a${c} ${c} 0 0 1 ${-c} ${-c}v${2 * c - h}a${c} ${c} 0 0 1 ${c} ${-c}Z")`;
  };
  const wrote = new WeakMap<HTMLElement, Record<string, string>>();
  /** Set styles, touching only the ones that changed. */
  function style(el: HTMLElement, css: Record<string, string>) {
    let was = wrote.get(el);
    if (!was) wrote.set(el, (was = {}));
    for (const k in css)
      if (was[k] !== css[k]) {
        was[k] = css[k];
        el.style.setProperty(k, css[k]);
      }
  }
  const laid = new Map<HTMLElement, Rect>();
  const carry = (r: Rect, g: Rect) => `translate(${r.x - g.x}px, ${r.y - g.y}px) scale(${r.w / g.w}, ${r.h / g.h})`;
  /**
   * Put everything where the layout says. Each screen is laid out once, where it will come to rest, and carried there by a transform.
   * While a finger holds it (`held`) it keeps the size it had, and is laid out again on letting go.
   * On the way from one shape to another, each thing on the screen keeps its place and its proportions, and the frame is drawn by hand.
   */
  function place(held = false) {
    const l = stage.layout;
    // The ring lets touches beside it through to the artwork. While it slides there is nothing to clip.
    style(dial.canvas, {
      'clip-path': bound ? 'none' : `circle(${l.R + 14}px at ${l.cx}px ${l.cy - (win.h - TALL)}px)`,
    });
    for (const id of ['#hub', '#stamp']) style($(id), { translate: `calc(${l.cx}px - 50%) 0` });
    const over = onCanvas() ? (stand ?? cropRect(app.device)) : null;
    const rects = stage.pair ? [stage.pair.a, stage.pair.b] : [over ?? l];
    if (over) {
      const bare = small() && app.device.kind !== 'duo',
        f = square(over);
      if (bare) f.r = f.l = 0;
      if (JSON.stringify(f) !== JSON.stringify(stage.focus)) {
        stage.focus = f;
        stage.poke();
      }
    }
    const edges: Edge[] = [];
    document.querySelectorAll<HTMLElement>('.screen').forEach((s, i) => {
      const r = rects[i];
      if (s.hidden !== !r) s.hidden = !r;
      if (!r) return;
      const d = stage.pair ? pairOf()[i] : app.device;
      const bare = over && small() && d.kind !== 'duo';
      const g: Rect & { l?: number } = (held && laid.get(s)) || { ...(bound?.[i] ?? r) },
        side = Math.min(g.w, g.h);
      laid.set(s, g);
      style(s, {
        left: `${g.x}px`,
        top: `${g.y}px`,
        width: `${g.w}px`,
        height: `${g.h}px`,
        transform: carry(r, g),
        '--r': `${bare ? 0 : g.r}px`,
        '--l': `${bare ? 0 : (g.l ?? g.r)}px`,
        '--b': `${bare ? 0 : d.bezel * side}px`,
        '--m': `${d.rim ? d.rim * side : 1.5}px`,
      });
      const pose = d.kind === 'duo' && framing() ? (d.id === 'duo' ? 'shut' : 'open') : undefined;
      if (s.dataset.pose !== pose) {
        if (pose) s.dataset.pose = pose;
        else delete s.dataset.pose;
      }
      const sx = r.w / g.w,
        sy = r.h / g.h,
        odd = Math.abs(sx / sy - 1) > 0.005;
      s.classList.toggle('odd', odd);
      // A phone's furniture is measured in widths, a folding phone's and a computer's in heights.
      const k =
        d.kind === 'duo' || d.kind === 'desktop' || d.kind === 'wide'
          ? sy
          : d.kind === 'tablet'
            ? Math.min(sx, sy)
            : sx;
      for (const it of s.firstElementChild?.children ?? [])
        style(it as HTMLElement, { scale: odd ? `${k / sx} ${k / sy}` : 'none' });
      if (odd && !bare) {
        const short = Math.min(r.w, r.h);
        edges.push({
          rect: r,
          bezel: d.bezel * short,
          rim: d.rim ? d.rim * short : 1.5,
          metal: pose ? '#222226' : mixHex('#08080a', tone.ink, 0.34),
          spine: pose === 'shut',
        });
      }
      // The desktop's frame passes behind the phone. It is cut once, for where the two will stand.
      const p = stage.pair && !i && !aparted ? (bound?.[1] ?? stage.pair.b) : null;
      style(s, {
        'clip-path': p ? holeIn(g, { ...p, x: p.x - g.x, y: p.y - g.y }, pairOf()[1].bezel * p.w + 2) : 'none',
      });
    });
    rim.draw(edges);
    poseButton();
    dial.draw();
  }
  /* ---------- Opening and closing a folding phone ---------- */

  let endFold: (() => void) | null = null,
    unfolding = false;
  const landFold = () => {
    endFold?.();
    endFold = null;
    stage.away = false;
    $('#screens').hidden = false;
  };
  function poseButton() {
    const b = $<HTMLButtonElement>('#pose'),
      on = framing() && app.device.kind === 'duo';
    b.hidden = !on;
    if (!on) return;
    const a = zone(),
      shut = app.device.id === 'duo';
    style(b, { left: `${a.x + a.w / 2}px`, top: `${a.y + a.h + 18}px` });
    if (b.dataset.pose === app.device.id) return;
    b.dataset.pose = app.device.id;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${shut ? 'M12 5v14M12 5l-8 2v10l8 2M12 5h8v14h-8' : 'M7 4h7a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H7zM4.500 5v14'}"/></svg><span>${shut ? 'Open iPhone Duo' : 'Close iPhone Duo'}</span>`;
  }
  /** Everything on one of its screens, ready to be carried by the moving phone. */
  async function faceOf(d: Device): Promise<Face> {
    const doc = store.current,
      l: Rect = onCanvas() ? cropRect(d) : target(d),
      side = Math.min(l.w, l.h),
      z = zoneOf(d),
      look = lookFor(doc, aspectOf(d), canvas());
    const w = Math.round(l.w * stage.dpr),
      h = Math.round(l.h * stage.dpr);
    const data = await engine.readRegion(look, stage.phase, { w, h }, { x: 0, y: 0, w, h }, 1, z);
    const seen = await engine.sample(look, stage.phase, d.w, d.h, z);
    const picture = document.createElement('canvas');
    picture.width = w;
    picture.height = h;
    picture
      .getContext('2d')!
      .putImageData(new ImageData(new Uint8ClampedArray(data as Uint8Array<ArrayBuffer>), w, h), 0, 0);
    return {
      rect: { x: l.x, y: l.y, w: l.w, h: l.h, r: l.r, l: l.l },
      bezel: d.bezel * side,
      rim: (d.rim ?? 0) * side,
      picture,
      html: overlayHTML(d, app.view),
      inked: reading(seen, clockOf(d, app.view)).ink === 'Black',
    };
  }
  async function pose() {
    if (unfolding || job || app.device.kind !== 'duo' || !framing()) return;
    if (endFold) relayout(false);
    unfolding = true;
    const from = app.device,
      opening = from.id === 'duo',
      to = device(opening ? 'duo-open' : 'duo'),
      doc = store.current,
      mode = app.mode;
    let faces: Face[] = [];
    try {
      await firstCrop(to);
      if (!stage.reduced) faces = await Promise.all([faceOf(from), faceOf(to)]);
    } finally {
      unfolding = false;
    }
    if (store.current !== doc || app.mode !== mode || app.device !== from) return;
    app.device = to;
    sound.lock();
    const seen = { ...part };
    relayout(false);
    Object.assign(stage.layout, target());
    Object.assign(part, partFor());
    place();
    judgeSoon(0);
    if (!faces.length) return;
    // The picture around the phone moves to its new size while the phone opens.
    if (onCanvas()) {
      Object.assign(part, seen);
      gsap.to(part, { ...partFor(), duration: 1.1, ease: 'power2.inOut', onUpdate: () => stage.poke() });
    }
    const [shut, open] = opening ? faces : [faces[1], faces[0]];
    stage.away = true;
    stage.poke();
    $('#screens').hidden = true;
    const mine = (endFold = fold($('#fold'), shut, open, opening, () => {
      // The live picture is back underneath before the moving phone is taken away.
      gsap.killTweensOf(part);
      Object.assign(part, partFor());
      stage.away = false;
      stage.poke();
      $('#screens').hidden = false;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (endFold === mine) landFold();
        }),
      );
    }));
  }
  $('#pose').addEventListener('click', () => void pose());

  function screens() {
    const list = document.querySelectorAll<HTMLElement>('.screen');
    const [desk, phone] = pairOf(),
      d = app.device;
    body.classList.toggle('duo', d.kind === 'duo');
    const see = (x: Device, v: Overlay): Overlay => (x.views.some((q) => q.id === v) ? v : x.views[0].id);
    if (pairOn()) {
      list[0].innerHTML = overlayHTML(desk, see(desk, app.view));
      list[1].innerHTML = overlayHTML(phone, app.view);
      stage.zones.wide = zoneOf(desk);
      stage.zones.tall = zoneOf(phone);
    } else {
      list[0].innerHTML = framing() ? overlayHTML(d, see(d, app.view)) : '';
      list[1].innerHTML = '';
      stage.zones[shapeOfDevice(d)] = zoneOf(d);
    }
  }

  /* ---------- Colour of the room ---------- */

  let tone = toneOf(store.current);
  /** How far round the arc on Freeze has gone: the place in the loop of a held frame, or the progress of a save. */
  let sweepAt = 0;
  function paintRoom(doc = stage.turning ? store.docFor(ARTS[behind].id) : store.current) {
    tone = toneOf(doc);
    // A tinted wall changes how a palette looks, so the room goes grey while colours are being judged.
    if (app.mode !== 'explore')
      tone = { ...tone, ground: tone.dark ? '#151515' : '#ececec', ink: tone.dark ? '#f4f4f4' : '#161616' };
    const s = document.documentElement.style;
    s.setProperty('--ground', tone.ground);
    s.setProperty('--ink', tone.ink);
    s.setProperty('--accent', tone.accent);
    s.setProperty('--act', tone.dark ? '#f6f2ea' : '#17150f');
    s.setProperty('--onact', tone.dark ? '#15130f' : '#ffffff');
    s.setProperty('--onaccent', contrast(luminance(tone.accent), luminance('#0c0a10')) > 5 ? '#0c0a10' : '#ffffff');
    body.classList.toggle('pale', !tone.dark);
    dial.tone = tone;
    gauge.draw(wrap(stage.phase, 1), sweepAt, tone);
    stage.setGround(tone.ground);
    dial.draw(true);
  }

  /** Judge the picture behind the clock of a lock screen, then set the clock to whichever ink reads best, as a phone would. */
  let judging = 0;
  function judgeSoon(ms = 260) {
    clearTimeout(judging);
    judging = window.setTimeout(() => void judge(), ms);
  }
  const lumaAt = (px: Uint8Array, x: number, y: number) => {
    const i = (y * 64 + x) * 4;
    return 0.2126 * toLinear(px[i] / 255) + 0.7152 * toLinear(px[i + 1] / 255) + 0.0722 * toLinear(px[i + 2] / 255);
  };
  const stats = (px: Uint8Array, x0: number, x1: number, y0: number, y1: number, tail = 0.1) => {
    const v: number[] = [];
    for (let y = Math.floor(y0 * 64); y < Math.min(64, y1 * 64); y++)
      for (let x = Math.floor(x0 * 64); x < Math.min(64, x1 * 64); x++) v.push(lumaAt(px, x, Math.max(0, y)));
    v.sort((a, b) => a - b);
    return { lo: v[Math.floor(v.length * tail)], hi: v[Math.floor(v.length * (1 - tail))], mid: v[v.length >> 1] };
  };
  const reading = (px: Uint8Array, z: readonly (number | undefined)[]) => {
    // One figure lost against a bright fold is enough to spoil a clock, so nearly the brightest and darkest parts count.
    const [y = 0, half = 0, left = 0.12, right = 0.88] = z;
    const s = stats(px, left, right, Math.max(0, y - half), Math.min(1, y + half), 0.05);
    const white = contrast(1, s.hi),
      black = contrast(0, s.lo);
    const ink = white * 1.25 >= black ? 'White' : 'Black';
    return { ink, best: ink === 'White' ? white : black };
  };
  /** The piece that lies behind the title just now. */
  let behind = indexOf(store.current.art);
  async function judge() {
    // On the artwork the lettering is always white over the same black shade, so there is nothing to judge. Beside a device it stands on the room.
    body.classList.toggle('light', framing() && !onCanvas() && !tone.dark);
    body.classList.toggle('bare', framing() && !(onCanvas() && small()));
    if (!framing()) return;
    if (stage.hold || stage.turning) return judgeSoon();
    const doc = store.current;
    const list = document.querySelectorAll<HTMLElement>('.screen');
    const shown = pairOn() ? pairOf() : [app.device];
    for (const [i, d] of shown.entries()) {
      const z = stage.zones[shapeOfDevice(d)];
      const px = await engine.sample(lookFor(doc, aspectOf(d), canvas()), stage.phase, d.w, d.h, z);
      const r = reading(px, clockOf(d, d.views.some((v) => v.id === app.view) ? app.view : 'home'));
      list[i].classList.toggle('inked', r.ink === 'Black');
      if (d === app.device && app.mode === 'frame' && $('#reading')) {
        const tall = shapeOfDevice(d) === 'tall' || d.kind === 'duo',
          what = tall ? 'clock' : d.kind === 'wide' ? 'taskbar' : 'menu bar';
        const calm = doc.framing[slotOfDevice(d)].quiet > 0;
        // Speak only when there is something to do: under 3 to 1, the least for lettering this large. The Home Screen has no large clock to judge.
        const mute = (tall && app.view === 'home') || (r.best >= 3 && !calm);
        write($('#reading'), mute ? '' : calm ? `Darkened behind the ${what}.` : `Low contrast behind the ${what}.`);
        write($('#calm'), calm ? 'Undo' : `Darken behind ${what}`);
        $('#calm').hidden = mute;
      }
    }
  }

  /* ---------- What the ring measures ---------- */

  /** The cue under the pointer is for someone who has never turned the ring, and goes for good once they have. */
  let newcomer = true;
  try {
    newcomer = !localStorage.getItem('wallshader.turned');
  } catch {
    /* storage unavailable */
  }
  const pieces: Scale = {
    id: 'pieces',
    name: 'Collection',
    pitch: 0,
    min: 0,
    max: ARTS.length - 1,
    loop: true,
    major: 1,
    minor: 0.1,
    label: (v) => ARTS[wrap(Math.round(v))].name,
    value: () => stage.x,
    text: () => ARTS[wrap(Math.round(stage.target))].name,
    rest: () =>
      app.turned || !newcomer ? '' : matchMedia('(pointer: coarse)').matches ? 'Swipe to browse' : 'Drag to browse',
    begin: () => {
      stage.dragging = true;
    },
    input: (v) => {
      stage.x = v;
      stage.poke();
    },
    end: (vel) => {
      stage.dragging = false;
      stage.target = Math.round(stage.x + clamp(vel * 0.16, -1, 1));
      stage.settle();
    },
    step: (d) => stage.turn(d),
    tap: (v) => {
      const d = Math.round(v) - Math.round(stage.target);
      if (d) stage.turn(Math.sign(d));
    },
  };
  let lastTick = 0;
  const time: Scale = {
    id: 'time',
    name: 'Moment in the loop',
    pitch: 0,
    min: 0,
    max: 0,
    loop: true,
    major: 1,
    minor: 0.1,
    label: (v) => {
      const L = store.def.loop;
      return `${wrap(Math.round(v), L)}s`;
    },
    value: () => stage.phase * store.def.loop,
    text: () => `${(wrap(stage.phase, 1) * store.def.loop).toFixed(1)} of ${store.def.loop} seconds`,
    begin: () => holdStill(),
    input: (v) => {
      stage.phase = v / store.def.loop;
      const k = Math.round(v * 10);
      if (k !== lastTick) {
        lastTick = k;
        if (k % 10) sound.tick();
        else sound.detent();
      }
      stage.poke();
    },
    // No coasting: the frame under the finger is the frame that stays.
    end: () => {
      lastTick = 0;
      afterScrub();
    },
    tap: (v) => {
      stage.phase = Math.round(v * 10) / 10 / store.def.loop;
      sound.tick();
      stage.poke();
      afterScrub();
    },
    step: (d) => {
      holdStill();
      stage.phase += (d * 0.05) / store.def.loop;
      sound.tick();
      stage.poke();
      afterScrub();
    },
  };
  let scrubT = 0;
  const afterScrub = () => {
    judgeSoon();
    clearTimeout(scrubT);
    scrubT = window.setTimeout(() => {
      if (app.mode === 'create') drawThumbs();
      sync();
    }, 180);
  };
  const common = [
    { id: 'motion', label: 'Movement range', min: 0, max: 1.8, value: 1, ends: undefined },
    { id: 'grain', label: 'Grain', min: 0, max: 1, value: 0.16, ends: undefined },
  ];
  const paramOf = (id: string) => [...store.def.params, ...common].find((p) => p.id === id)!;
  const readParam = (id: string) =>
    id === 'motion' ? store.current.motion : id === 'grain' ? store.current.grain : store.current.params[id];
  const writeParam = (id: string, v: number) => {
    const p = paramOf(id) as ArtDef['params'][number];
    v = clamp(p.step ? Math.round(v / p.step) * p.step : v, p.min, p.max);
    if (id === 'motion') store.current.motion = v;
    else if (id === 'grain') store.current.grain = v;
    else store.current.params[id] = v;
    store.touch();
  };
  const show = (id: string, v = readParam(id)) => {
    const p = paramOf(id) as ArtDef['params'][number];
    if (/light|angle/.test(id)) return `${Math.round((v * 180) / Math.PI)}°`;
    if (p.step) return String(Math.round(v));
    if (id === 'open') return `${Math.round(((v - p.min) / (p.max - p.min)) * 100)}%`;
    return String(Math.round(((v - p.min) / (p.max - p.min)) * 100));
  };
  const onTime = () => app.mode !== 'explore' || (!stage.playing && !app.browsing);
  function chooseScale() {
    const half = Math.acos(clamp(1 - hump() / stage.layout.R, -1, 1));
    // Close enough that both neighbours can always be read and tapped.
    pieces.pitch = small()
      ? Math.min(half * 0.82, Math.asin(Math.min(0.9, (win.w * 0.36) / (stage.layout.R - 37))))
      : Math.min(half * 0.62, 0.3);
    time.pitch = small() ? 0.2 : 0.115;
    dial.set(onTime() ? time : pieces);
    gsap.killTweensOf(dial.swap);
    if (dial.swap.v < 1)
      gsap.to(dial.swap, { v: 1, duration: stage.reduced ? 0 : 0.5, ease: 'power3.out', onUpdate: () => dial.draw() });
    dial.draw(true);
    caption();
  }

  /* ---------- Panel ---------- */

  const thumbs = new Map<string, string>();
  let thumbQueue: Promise<unknown> = Promise.resolve();
  function thumb(look: Look, phase: number, el: HTMLElement, w = 216, h = 216) {
    const code = JSON.stringify([look, Math.round(wrap(phase, 1) * 1e4), w, h]);
    el.dataset.want = code;
    const hit = thumbs.get(code);
    if (hit) {
      el.style.backgroundImage = `url(${hit})`;
      return;
    }
    thumbQueue = thumbQueue
      .then(async () => {
        if (!el.isConnected || stage.hold || el.dataset.want !== code) return;
        const px = await engine.readRegion(look, phase, { w, h }, { x: 0, y: 0, w, h }, 1, stage.zones.tall);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')!.putImageData(
          new ImageData(new Uint8ClampedArray(px as Uint8Array<ArrayBuffer>), w, h),
          0,
          0,
        );
        const url = c.toDataURL('image/jpeg', 0.88);
        if (thumbs.size > 160) thumbs.clear();
        thumbs.set(code, url);
        if (el.dataset.want === code) el.style.backgroundImage = `url(${url})`;
        stage.poke();
      })
      .catch(() => {});
  }
  /** Small pictures share one wide crop of the canvas, so only the change differs. */
  const smallLook = (d: Doc): Look => {
    const A = canvas();
    return { ...lookOf(d, A), quiet: 0, cut: cutOf({ x: 0.5, y: 0.5, s: 1, a: A }, 1) };
  };
  const samePalette = (a: Palette, b: Palette) => a.every((h, i) => h === b[i]);
  const paletteName = (d = aim()) =>
    store.def.presets.find((p) => samePalette(p.palette, d.palette))?.name ?? 'Your colours';

  /** Travel from one look to another instead of cutting. Only numbers travel. */
  let blending: gsap.core.Tween | undefined;
  let pending: Doc | null = null;
  /** The document as it will be once the current change has landed. */
  const aim = () => pending ?? store.current;
  /** Land the change that is still travelling, so the next edit, undo or save starts from the real thing. */
  function land() {
    if (!pending) return;
    blending?.kill();
    const to = pending;
    pending = null;
    store.set(to);
    store.commit();
  }
  /** A look part of the way from one to another. */
  function between(from: Doc, to: Doc, k: number): Doc {
    if (k <= 0) return from;
    if (k >= 1) return to;
    const n = copyDoc(to);
    n.seed = k < 0.5 ? from.seed : to.seed;
    for (const p of store.def.params)
      n.params[p.id] = p.step
        ? (k < 0.5 ? from : to).params[p.id]
        : from.params[p.id] + (to.params[p.id] - from.params[p.id]) * k;
    n.grain = from.grain + (to.grain - from.grain) * k;
    n.palette = to.palette.map((c, i) => mixHex(from.palette[i], c, k)) as Palette;
    return n;
  }
  function blend(to: Doc) {
    // Start from what is on screen, which may already be the edit itself.
    const from = copyDoc(shown(store.current));
    if (trial) {
      gsap.killTweensOf(trial);
      trial = null;
    }
    land();
    if (from.art !== to.art || stage.reduced) {
      store.set(to);
      store.commit();
      landed();
      return;
    }
    pending = to;
    const k = { t: 0 };
    blending = gsap.to(k, {
      t: 1,
      duration: 0.6,
      ease: 'power3.inOut',
      onUpdate: () => {
        store.set(copyDoc(between(from, to, k.t)));
      },
      onComplete: () => {
        land();
        landed();
      },
    });
  }
  function landed() {
    paintRoom();
    drawThumbs();
    sync();
    judgeSoon();
  }

  const panel = $('#panel'),
    sheet = $('#sheet');
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const row = (id: string) => {
    const p = paramOf(id);
    const ends = (p as any).ends ? `, from ${(p as any).ends[0]} to ${(p as any).ends[1]}` : '';
    return `<label class="row" data-param="${id}"><span>${p.label}</span><output></output><input type="range" min="${p.min}" max="${p.max}" step="${(p as any).step ?? (p.max - p.min) / 400}" aria-label="${p.label}${ends}" /></label>`;
  };
  const seg = (name: string, items: [string, string][], current: string) =>
    `<div class="seg" role="group" aria-label="${name}">${items.map(([v, l]) => `<button type="button" data-${name.toLowerCase().replace(/\W/g, '')}="${v}" aria-pressed="${v === current}">${l}</button>`).join('')}</div>`;

  const icons = {
    undo: 'M5 9h9a5 5 0 0 1 0 10h-3M5 9l4-4M5 9l4 4',
    redo: 'M19 9h-9a5 5 0 0 0 0 10h3M19 9l-4-4M19 9l-4 4',
    fold: 'M5 9l7 7 7-7',
    close: 'M6 6l12 12M18 6L6 18',
  };
  const tool = (id: keyof typeof icons, label: string) =>
    `<button type="button" class="tool" data-do="${id}" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg></button>`;
  /** The way back to the collection. A wide window has its own beside the timeline; a small one needs it wherever it is. */
  const out = '<button type="button" class="out" data-do="browse">Browse artworks</button>';
  const headOf = (name: string, tools: string) =>
    `${out}<div class="head"><h3 id="work">${name}</h3>${tools}${tool('close', 'Close')}</div>`;

  function build() {
    const def = store.def;
    panel.hidden = app.mode === 'explore' || app.mode === 'frame';
    $('#framebar').hidden = app.mode !== 'frame';
    if (app.mode === 'frame') {
      frameBar();
      return;
    }
    if (app.mode === 'explore') return;
    const top = $('.scroll', sheet)?.scrollTop ?? 0;
    if (app.mode === 'create') {
      const d = aim();
      sheet.innerHTML = `${headOf('', tool('undo', 'Undo') + tool('redo', 'Redo') + tool('fold', 'Fold the controls away'))}
        <div class="tabs" role="group" aria-label="Controls">${(
          [
            ['shape', 'Shape'],
            ['colour', 'Colour'],
            ['fine', 'Fine-tune'],
          ] as const
        )
          .map(([g, l]) => `<button type="button" data-group="${g}" aria-pressed="${g === app.group}">${l}</button>`)
          .join('')}</div>
        <div class="scroll" data-show="${app.group}">
          <section class="g-shape"><h4>Shape</h4><div class="moves">${[0, 1, 2].map((i) => `<button type="button" data-move="${i}"><span class="pic"></span><b></b></button>`).join('')}</div><button type="button" class="act" data-do="shuffle">Random variation</button></section>
          <section class="g-colour"><h4>Colour</h4><div class="hues">${def.presets.map((p, i) => `<button type="button" data-hue="${i}"><span class="bar">${p.palette.map((c) => `<i style="background:${c}"></i>`).join('')}</span>${esc(p.name)}</button>`).join('')}</div></section>
          <section class="g-fine"><button type="button" class="reveal" data-do="fine" aria-expanded="${app.group === 'fine'}">Fine-tune</button><div class="fine">
            ${groupsOf(def)
              .map(
                ([name, ids], i) =>
                  `<h4>${name}${i ? '' : ' <button type="button" data-do="reset">Reset</button>'}</h4>${ids.map(row).join('')}`,
              )
              .join('')}
            <h4>Each colour <button type="button" data-do="hue">Shift all</button></h4>
            <div class="stops">${d.palette.map((c, i) => `<label style="background:${c}"><input type="color" value="${c}" data-stop="${i}" aria-label="${['Shadow', 'Deep', 'Middle', 'Light', 'Highlight'][i]} colour" /></label>`).join('')}</div>
            <div class="vary"><button type="button" class="tool" data-seed="-1" aria-label="Previous variation"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><output data-seedno aria-live="polite"></output><button type="button" class="tool" data-seed="1" aria-label="Next variation"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div>
          </div></section>
        </div>`;
      drawThumbs();
    } else if (app.mode === 'export') buildExport();
    else {
      sheet.innerHTML = `${headOf('Favourites', '')}<div class="scroll">${store.favourites.length ? `<div class="moves">${store.favourites.map((f, i) => `<div class="keep"><button type="button" data-kept="${i}"><span class="pic"></span><b>${esc(f.name)}</b></button><button type="button" class="drop" data-drop="${i}" aria-label="Remove ${esc(f.name)} from favourites" title="Remove"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons.close}"/></svg></button></div>`).join('')}</div>` : '<p>Nothing kept yet. When a frame feels right, choose Keep beside the artwork and it will wait for you here, with its colours, shape and crop.</p>'}</div>`;
      sheet.querySelectorAll<HTMLElement>('.pic').forEach((el, i) => {
        const d = decodeDoc(store.favourites[i].code);
        if (d) thumb(smallLook(adopt(d.doc)), d.phase ?? 0.12, el);
      });
    }
    const scroll = $('.scroll', sheet);
    if (scroll) scroll.scrollTop = top;
    sync();
  }
  /** Three pictures of what one change would do, at this moment, in this crop and in these colours. */
  function drawThumbs() {
    if (app.mode !== 'create') return;
    sheet.querySelectorAll<HTMLElement>('[data-move]').forEach((b, i) => {
      const t = tryMove(aim(), i);
      write($('b', b), t.label);
      thumb(smallLook(t.doc), stage.phase, $('.pic', b));
    });
  }
  function frameBar() {
    const d = app.device,
      tall = shapeOfDevice(d) === 'tall',
      duo = d.kind === 'duo';
    $('#framebar').innerHTML = `<div class="segs">${seg(
      'Aim',
      [
        ['tall', 'Phone'],
        ['duo', 'Foldable'],
        ['wide', 'Desktop'],
      ],
      duo ? 'duo' : tall ? 'tall' : 'wide',
    )}${
      tall || duo
        ? seg(
            'View',
            [
              ['lock', small() ? 'Lock' : 'Lock Screen'],
              ['home', small() ? 'Home' : 'Home Screen'],
            ],
            app.view,
          )
        : ''
    }</div>
      <p class="how">${small() ? 'Drag to move, pinch to resize, tap to hide controls.' : 'Drag to move the picture, scroll to resize it. Click it to hide the controls.'}</p>
      <p class="read"><span id="reading"></span> <button type="button" id="calm" data-do="calm" hidden></button></p>
      ${out}`;
    judgeSoon(0);
  }
  const dims = () => {
    const c = app.device;
    return `<div class="dims"><input type="number" inputmode="numeric" min="64" max="16384" value="${c.w}" data-dim="w" aria-label="Width in pixels" /><span>×</span><input type="number" inputmode="numeric" min="64" max="16384" value="${c.h}" data-dim="h" aria-label="Height in pixels" /></div>`;
  };

  function sync() {
    const c = store.current,
      d = aim();
    const undo = sheet.querySelector<HTMLButtonElement>('[data-do=undo]'),
      redo = sheet.querySelector<HTMLButtonElement>('[data-do=redo]');
    if (undo) undo.disabled = !store.canUndo && !pending;
    if (redo) redo.disabled = !store.canRedo;
    syncQuick();
    write($('#t-kept span'), `Favourites${store.favourites.length ? `, ${store.favourites.length}` : ''}`);
    if (app.mode === 'create') write($('#work'), `${store.def.name} · ${paletteName(d)}`);
    sheet
      .querySelectorAll<HTMLElement>('[data-hue]')
      .forEach((b, i) => attr(b, 'aria-pressed', String(samePalette(store.def.presets[i].palette, d.palette))));
    sheet.querySelectorAll<HTMLElement>('[data-param]').forEach((r) => {
      const id = r.dataset.param!,
        p = paramOf(id),
        v = readParam(id);
      const i = $<HTMLInputElement>('input', r),
        text = show(id);
      if (r !== pulled && i.value !== String(v)) i.value = String(v);
      attr(i, 'aria-valuetext', text);
      tell($('output', r), id, text);
      style(r, { '--v': String(Math.max(0.001, (v - p.min) / (p.max - p.min))) });
    });
    // The swatches go straight to the colours the picture is travelling to.
    sheet.querySelectorAll<HTMLInputElement>('[data-stop]').forEach((el) => {
      const h = d.palette[+el.dataset.stop!];
      if (el.value !== h) el.value = h;
      style(el.parentElement!, { background: h });
    });
    const no = sheet.querySelector('[data-seedno]');
    if (no) write(no, `Variation ${c.seed}`);
  }
  /** The buttons beside the artwork, and their twin in the menu for the places where they do not fit. */
  let quickFor = '';
  const quickKey = () => `${store.current.art} ${stage.playing ? '' : stage.phase}`;
  function syncQuick() {
    quickFor = quickKey();
    const kept = store.isFavourite(heldPhase()),
      words = kept ? 'Remove from favourites' : 'Add to favourites',
      b = $('#q-keep');
    write($('#t-keep span'), words);
    write($('span', b), kept ? 'Kept' : 'Keep');
    attr(b, 'title', `${words} (K)`);
    attr(b, 'aria-label', words);
    b.classList.toggle('on', kept);
    const none = !store.canUndo && !pending,
      undo = $('#q-undo');
    if (undo.hidden !== none) undo.hidden = none;
  }
  const attr = (el: Element, k: string, v: string) => {
    if (el.getAttribute(k) !== v) el.setAttribute(k, v);
  };
  /** The number beside a slider starts as plain text. Once it moves, every value it can take is written on a strip that slides. */
  const strips = new WeakMap<HTMLElement, { text: string; at?: Map<string, number>; to?: (i: number) => void }>();
  function tell(el: HTMLElement, id: string, text: string) {
    const s = strips.get(el);
    if (s?.text === text) return;
    if (!s) {
      el.textContent = text;
      strips.set(el, { text });
      return;
    }
    s.text = text;
    if (!s.to) {
      const p = paramOf(id),
        all = new Set(Array.from({ length: 1201 }, (_, i) => show(id, p.min + ((p.max - p.min) * i) / 1200)));
      s.at = new Map([...all.add(text)].map((v, i) => [v, i]));
      s.to = reel(el, [...s.at.keys()]);
    }
    const i = s.at!.get(text);
    if (i === undefined) {
      el.textContent = text;
      s.to = undefined;
    } else s.to(i);
  }
  const heldPhase = () => (stage.playing ? undefined : wrap(stage.phase, 1));

  /**
   * Dragging a slider. The whole row is the handle and its line ends under the pointer. The browser's own thumb would be laid out on
   * every step, so the input is only told where it ended up; it still answers the keyboard and screen readers.
   */
  let pulled: HTMLElement | null = null;
  sheet.addEventListener('pointerdown', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('[data-param]');
    if (!r || e.button || pulled) return;
    const i = $<HTMLInputElement>('input', r),
      box = r.getBoundingClientRect(),
      min = +i.min,
      max = +i.max,
      step = +i.step,
      from = e.clientX;
    let going = e.pointerType === 'mouse',
      last = '';
    const to = (x: number) => {
      const v = min + Math.round((clamp((x - box.x) / box.width, 0, 1) * (max - min)) / step) * step,
        now = String(v);
      if (now === last) return;
      last = now;
      land();
      writeParam(r.dataset.param!, v);
    };
    const drag = (n: PointerEvent) => {
      if (n.pointerId !== e.pointerId) return;
      // A finger may be about to scroll the panel instead.
      if (!going && Math.abs(n.clientX - from) > 4) going = true;
      if (going) to(n.clientX);
    };
    const drop = (n: PointerEvent) => {
      if (n.pointerId !== e.pointerId) return;
      if (n.type === 'pointerup' && !going) to(n.clientX);
      pulled = null;
      for (const [t, f] of [
        ['pointermove', drag],
        ['pointerup', drop],
        ['pointercancel', drop],
      ] as const)
        r.removeEventListener(t, f);
      if (last) {
        store.commit();
        landed();
      }
    };
    pulled = r;
    r.setPointerCapture(e.pointerId);
    for (const [t, f] of [
      ['pointermove', drag],
      ['pointerup', drop],
      ['pointercancel', drop],
    ] as const)
      r.addEventListener(t, f);
    if (going) to(from);
  });

  // Pressing a row gives its input the focus, so the arrow keys carry on from there.
  sheet.addEventListener('mousedown', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('[data-param]');
    if (r) {
      e.preventDefault();
      $('input', r).focus({ preventScroll: true });
    }
  });

  sheet.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    const param = el.closest<HTMLElement>('[data-param]')?.dataset.param;
    land();
    if (param) writeParam(param, +el.value);
    else if (el.dataset.stop) {
      store.current.palette[+el.dataset.stop] = el.value;
      store.touch();
    } else if (el.dataset.dim) {
      const v = Math.round(+el.value);
      if (v >= 64 && v <= 16384) {
        app.device[el.dataset.dim as 'w' | 'h'] = v;
        relayout();
        void syncExport();
      }
    }
  });
  sheet.addEventListener('change', () => {
    store.commit();
    landed();
  });
  const click = (e: Event) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.move) {
      sound.tick();
      blend(tryMove(aim(), +d.move).doc);
      drawThumbs();
    } else if (d.hue) {
      const n = copyDoc(aim());
      n.palette = [...store.def.presets[+d.hue].palette];
      sound.tick();
      blend(n);
      drawThumbs();
      sync();
    } else if (d.group) {
      app.group = d.group as Group;
      panel.classList.remove('folded');
      build();
    } else if (d.kept) {
      const k = decodeDoc(store.favourites[+d.kept].code);
      if (k) open(adopt(k.doc), k.phase);
    } else if (d.drop) {
      const back = store.dropFavourite(+d.drop);
      build();
      (
        $(`[data-drop="${Math.min(+d.drop, store.favourites.length - 1)}"]`, sheet) ?? $('[data-do=close]', sheet)
      )?.focus({
        preventScroll: true,
      });
      say('Removed from favourites', {
        label: 'Undo',
        run: () => {
          back();
          if (app.mode === 'kept') build();
        },
      });
    } else if (d.seed) {
      land();
      store.current.seed = clamp(store.current.seed + +d.seed, 1, 999);
      store.touch();
      store.commit();
      sound.detent();
      landed();
    } else if (d.aim) {
      aimAt(
        d.aim === 'duo'
          ? own.kind === 'duo'
            ? own
            : device('duo')
          : d.aim === 'tall'
            ? own.kind === 'tablet'
              ? own
              : pairPhone()
            : shapeOfDevice(own) === 'wide' && own.kind !== 'duo'
              ? own
              : device('desktop'),
      );
    } else if (d.view) {
      app.view = d.view as Overlay;
      screens();
      build();
      judgeSoon(0);
    } else if (d.do === 'undo') tools.undo();
    else if (d.do === 'redo') tools.redo();
    else if (d.do === 'fold') {
      const f = panel.classList.toggle('folded');
      b.setAttribute('aria-expanded', String(!f));
    } else if (d.do === 'close') leave();
    else if (d.do === 'browse') browse();
    else if (d.do === 'shuffle') void tools.shuffle();
    else if (d.do === 'link') void tools.link();
    else if (d.do === 'fine') {
      app.group = app.group === 'fine' ? 'shape' : 'fine';
      build();
      if (app.group === 'fine') {
        // Scroll the panel alone. scrollIntoView would also push the whole studio up.
        const box = $('.scroll', sheet),
          by = $('.g-fine', sheet).getBoundingClientRect().top - box.getBoundingClientRect().top;
        box.scrollTo({ top: box.scrollTop + by, behavior: stage.reduced ? 'auto' : 'smooth' });
      }
    } else if (d.do === 'reset') {
      const n = copyDoc(aim()),
        p = docFrom(store.def);
      n.params = p.params;
      n.motion = p.motion;
      n.grain = p.grain;
      blend(n);
    } else if (d.do === 'hue') {
      const n = copyDoc(aim());
      n.palette = shiftPalette(n.palette, 0.62);
      blend(n);
    } else if (d.do === 'calm') {
      const f = store.current.framing[slotOfDevice(app.device)];
      f.quiet = f.quiet > 0 ? 0 : 0.9;
      store.touch();
      store.commit();
      judgeSoon(0);
    } else if (d.for) {
      if (job) return;
      if (d.for !== 'both' && d.for !== 'duo') {
        const p = d.for === 'phone';
        if (app.pair || isPhone(app.device) !== p)
          void aimAt(p ? pairPhone() : own.kind === 'wide' || own.kind === 'desktop' ? own : device('desktop'));
        return;
      }
      if (app.pair && (d.for === 'duo') === (app.device.kind === 'duo')) return;
      if (d.for === 'duo') {
        if (app.device.kind !== 'duo') app.device = device('duo');
      } else if (app.device.kind === 'duo') app.device = phoneFor();
      app.aimed = true;
      app.pair = true;
      app.saved = null;
      app.view = 'lock';
      sound.lock();
      void Promise.all(pairOf().map(firstCrop)).then(() => {
        relayout();
        build();
      });
    } else exportClick(b);
  };
  sheet.addEventListener('click', click);
  // Pointing at an edit, or reaching it by keyboard, shows it on the whole picture. Leaving puts the exact frame back.
  const offer = (el: EventTarget | null) => {
    const b = (el as HTMLElement | null)?.closest?.<HTMLElement>('[data-move], [data-hue]');
    if (!b) {
      tryOn(null);
      return;
    }
    if (b.dataset.move) tryOn(tryMove(aim(), +b.dataset.move).doc);
    else {
      const n = copyDoc(aim());
      n.palette = [...store.def.presets[+b.dataset.hue!].palette];
      tryOn(n);
    }
  };
  let over: Element | null = null;
  sheet.addEventListener('pointerover', (e) => {
    const b = (e.target as HTMLElement).closest('[data-move], [data-hue]');
    if (e.pointerType !== 'mouse' || b === over) return;
    over = b;
    offer(b);
  });
  sheet.addEventListener('pointerleave', () => {
    if (over) {
      over = null;
      offer(null);
    }
  });
  sheet.addEventListener('focusin', (e) => {
    if ((e.target as HTMLElement).matches(':focus-visible')) offer(e.target);
  });
  sheet.addEventListener('focusout', (e) => {
    if (!sheet.contains(e.relatedTarget as Node)) offer(null);
  });
  $('#framebar').addEventListener('click', click);

  async function aimAt(d: Device) {
    if (d === app.device && !app.pair) return;
    app.device = d;
    app.pair = false;
    app.aimed = true;
    app.saved = null;
    await firstCrop(d);
    relayout();
    build();
    judgeSoon();
  }

  /* ---------- Export ---------- */

  let job: AbortController | null = null;
  let exporter: typeof import('./exporter') | null = null;
  const files: Record<StillType, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  function clipSize(s: { w: number; h: number }) {
    const k = Math.min(1, app.clipScale / Math.min(s.w, s.h));
    return { w: Math.round((s.w * k) / 2) * 2, h: Math.round((s.h * k) / 2) * 2 };
  }
  function targets(): { w: number; h: number; name: string }[] {
    const [k, p] = pairOf(),
      duo = p.kind === 'duo';
    return app.pair
      ? [
          { name: duo ? 'duo-closed' : 'phone', w: p.w, h: p.h },
          { name: duo ? 'duo-open' : 'desktop', w: k.w, h: k.h },
        ]
      : [{ name: sizeName(app.device), w: app.device.w, h: app.device.h }];
  }
  const isPhone = (d: Device) => d.kind === 'iphone' || d.kind === 'android';
  let more = false;
  function buildExport() {
    const d = app.device,
      tall = shapeOfDevice(d) === 'tall';
    if (app.kind === 'live' && !tall && !app.pair) app.kind = 'still';
    const list = DEVICES.map(
      (x) =>
        `<li><button type="button" data-device="${x.id}" aria-pressed="${x === d}"><span>${x.name}</span><span>${x.w} × ${x.h}</span></button></li>`,
    ).join('');
    sheet.innerHTML = `${headOf('Save wallpaper', '')}<div class="scroll">
      ${seg(
        'For',
        [
          ['phone', 'Phone'],
          ['duo', 'Foldable'],
          ['desktop', 'Desktop'],
          ['both', 'Both'],
        ],
        app.pair
          ? d.kind === 'duo'
            ? 'duo'
            : 'both'
          : isPhone(d)
            ? 'phone'
            : d.kind === 'desktop' || d.kind === 'wide'
              ? 'desktop'
              : '',
      )}
      ${seg('Kind', [['still', 'Still'], ['loop', 'Loop'], ...(tall || app.pair ? [['live', 'Live Photo'] as [string, string]] : [])], app.kind)}
      <div class="note before"></div>
      <button type="button" class="go" data-do="export"><i></i><b></b></button>
      <ul class="takes" aria-label="What will be saved"></ul>
      <div class="note after"></div>
      <details class="more"${more ? ' open' : ''}><summary>More sizes and formats</summary>
        ${app.pair ? '' : `<h4>Screen</h4><ul class="list">${list}</ul>${d.id === 'custom' ? `<h4>Size</h4>${dims()}` : `<h4>Size</h4><ul class="list">${d.sizes.map((s) => `<li><button type="button" data-size="${s.w}x${s.h}" aria-pressed="${s.w === d.w && s.h === d.h}"><span>${s.name}</span><span>${s.w} × ${s.h}</span></button></li>`).join('')}</ul>`}`}
        ${
          app.kind === 'still'
            ? `<h4>Format</h4>${seg(
                'Still',
                [
                  ['image/png', 'PNG'],
                  ['image/jpeg', 'JPEG'],
                  ['image/webp', 'WebP'],
                ],
                app.still,
              )}`
            : ''
        }
        ${
          app.kind === 'loop'
            ? `<h4>Length</h4>${seg(
                'Seconds',
                [
                  ['5', '5 s'],
                  ['10', '10 s'],
                  ['15', '15 s'],
                  ['30', '30 s'],
                ],
                String(app.seconds),
              )}
          <h4>Frames per second</h4>${seg(
            'Fps',
            [
              ['30', '30'],
              ['60', '60'],
            ],
            String(app.fps),
          )}
          <h4>Detail</h4>${seg(
            'Clip',
            [
              ['720', '720p'],
              ['1080', '1080p'],
              ['2160', '4K'],
            ],
            String(app.clipScale),
          )}
          <h4>Format</h4>${seg(
            'Container',
            [
              ['mp4', 'MP4'],
              ['webm', 'WebM'],
            ],
            app.container,
          )}`
            : ''
        }
      </details></div>`;
    $<HTMLDetailsElement>('.more', sheet).addEventListener('toggle', (e) => {
      more = (e.target as HTMLDetailsElement).open;
    });
    void syncExport();
  }
  async function syncExport() {
    const go = sheet.querySelector<HTMLButtonElement>('.go');
    if (!go || job) return;
    exporter ??= await import('./exporter');
    if (!go.isConnected) return;
    const label = $('b', go),
      before = $('.before', sheet),
      after = $('.after', sheet),
      t = targets();
    const kind = app.kind,
      s = t[0];
    go.disabled = false;
    const form =
      kind === 'still'
        ? { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WebP' }[app.still]
        : kind === 'loop'
          ? `${app.container.toUpperCase()}, ${app.seconds} s`
          : 'Zip';
    const of = app.pair ? pairOf().reverse() : [app.device];
    $('.takes', sheet).innerHTML = (kind === 'live' ? t.slice(0, 1) : t)
      .map((x, i) => {
        const n = of[i],
          c = kind === 'loop' ? clipSize(x) : x;
        return `<li><span>${n.id === 'custom' || n.name === sizeName(n) ? n.name : /iPhone/.test(sizeName(n)) ? sizeName(n) : `${n.name}, ${sizeName(n)}`}</span><span>${c.w} × ${c.h} ${form}</span></li>`;
      })
      .join('');
    before.innerHTML = '';
    after.innerHTML = app.saved ?? '';
    if (kind === 'still') {
      label.textContent = app.pair ? 'Save both wallpapers' : 'Save wallpaper';
      const ok = t.every((x) => exporter!.canHold(x.w, x.h));
      go.disabled = !ok;
      if (!ok)
        before.innerHTML =
          '<p>This browser cannot hold an image that large. Choose a smaller size, or open Wallshader on a desktop computer.</p>';
    } else if (kind === 'loop') {
      const c = clipSize(s);
      label.textContent = app.pair ? 'Save both loops' : 'Save loop';
      for (const k of ['mp4', 'webm'] as Container[]) {
        const can = await exporter.codecFor(k, c.w, c.h, app.fps);
        const b = sheet.querySelector<HTMLButtonElement>(`[data-container="${k}"]`);
        if (b) b.disabled = !can;
        if (k === app.container) {
          go.disabled = !can;
          const pace = (Math.max(1, Math.round(app.seconds / store.def.loop)) * store.def.loop) / app.seconds;
          before.innerHTML = can
            ? `<p>A seamless ${k.toUpperCase()} for Android and desktop wallpaper apps. ${shapeOf(s.w / s.h) === 'tall' ? 'iPhone does not accept video as wallpaper; use Live Photo there.' : ''}${pace > 1.3 || pace < 0.77 ? ` At this length ${store.def.name} moves ${pace.toFixed(1)} times its usual speed.` : ''}</p>`
            : `<p>This browser cannot encode ${k.toUpperCase()} at this size. Try ${k === 'mp4' ? 'WebM' : 'MP4'} or a smaller size.</p>`;
        }
      }
    } else {
      const codec = await exporter.codecFor('mov', 1080, 1920, 30);
      go.disabled = !codec;
      label.textContent = 'Save Live Photo files';
      before.innerHTML = !codec
        ? '<p>This browser cannot encode the movie half of a Live Photo. Safari and Chrome on a recent Mac can.</p>'
        : `<p><b>You need a Mac for this one.</b> A website cannot put a Live Photo on an iPhone. You get a zip with a photo and a three second movie. On a Mac, unzip it and drag both files into Photos together; iCloud or AirDrop then brings it to your iPhone.</p>
        <p>It plays in Photos. Motion on the Lock Screen is not guaranteed, because Apple does not document what it checks for.${codec === 'avc' ? ' This browser writes H.264, which the Lock Screen is reported to refuse; Safari can write HEVC.' : ''} No Mac? Save the still.</p>`;
    }
    body.dataset.busy = '';
  }
  function exportClick(b: HTMLButtonElement) {
    const d = b.dataset;
    if (d.do === 'export') {
      if (job) {
        job.abort();
        return;
      }
      void run();
      return;
    }
    if (job) return;
    if (d.kind) app.kind = d.kind as 'still';
    else if (d.device) {
      void aimAt(device(d.device));
      return;
    } else if (d.size) {
      const [w, h] = d.size.split('x').map(Number);
      app.device.w = w;
      app.device.h = h;
      relayout();
    } else if (d.still) app.still = d.still as StillType;
    else if (d.seconds) app.seconds = +d.seconds;
    else if (d.fps) app.fps = +d.fps;
    else if (d.clip) app.clipScale = +d.clip;
    else if (d.container) app.container = d.container as Container;
    else return;
    app.saved = null;
    sound.tick();
    build();
  }
  async function run() {
    const ex = (exporter ??= await import('./exporter'));
    land();
    const go = $<HTMLButtonElement>('.go', sheet),
      label = $('b', go),
      bar = $('i', go);
    job = new AbortController();
    const { signal } = job;
    const doc = copyDoc(store.current),
      phase = stage.phase;
    stage.hold = true;
    body.dataset.busy = 'yes';
    const list = app.kind === 'live' ? [targets()[0]] : targets();
    const t0 = performance.now();
    let whole = 0;
    const progress =
      (n: number): Progress =>
      (done, note) => {
        whole = (n + done) / list.length;
        const left = whole > 0.04 ? (((performance.now() - t0) / whole) * (1 - whole)) / 1000 : 0;
        bar.style.transform = `scaleX(${1 - whole})`;
        const words = `${Math.floor(whole * 100)}%  ${note}${left > 3 ? `, ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.ceil(left)} s`} left` : ''}. Cancel`;
        write(label, words);
        sweep(whole);
      };
    try {
      const out: { blob: Blob; name: string }[] = [];
      for (const [i, t] of list.entries()) {
        const look = lookFor(doc, t.w / t.h, canvas()),
          z = stage.zones[t.w < t.h ? 'tall' : 'wide'];
        const base = `wallshader-${doc.art}-${doc.seed}${app.pair ? `-${t.name}` : ''}`;
        if (app.kind === 'still')
          out.push({
            blob: await ex.exportStill(engine, look, phase, t.w, t.h, app.still, z, progress(i), signal),
            name: `${base}-${t.w}x${t.h}.${files[app.still]}`,
          });
        else if (app.kind === 'loop') {
          const c = clipSize(t);
          out.push({
            blob: await ex.exportLoop(
              engine,
              look,
              phase,
              app.seconds,
              store.def.loop,
              app.fps,
              c.w,
              c.h,
              app.container,
              z,
              progress(i),
              signal,
            ),
            name: `${base}-${app.seconds}s-${c.w}x${c.h}.${app.container}`,
          });
        } else
          out.push({
            blob: (await ex.exportLivePhoto(engine, look, phase, store.def.loop, t.w, t.h, z, progress(i), signal)).zip,
            name: `${base}-live-photo.zip`,
          });
      }
      label.textContent = 'Saving';
      let kept = 0;
      for (const f of out) {
        if (await ex.save(f.blob, f.name)) kept++;
        await new Promise((r) => setTimeout(r, 350));
      }
      (window as any).__lastExport = out;
      if (!kept) {
        say('Not saved. The file is only a press away if you change your mind.');
        return;
      }
      sound.lock();
      stage.hold = false;
      stage.salute();
      const mb = out.reduce((n, f) => n + f.blob.size, 0) / 1e6;
      const size = `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
      const next =
        app.kind === 'live'
          ? 'Next: unzip it on a Mac and drag both files into Photos.'
          : app.kind === 'loop'
            ? 'Next: open it in your wallpaper app.'
            : app.device.kind === 'duo'
              ? 'Next: open on your iPhone Duo and save to Photos, then Settings, Wallpaper, Add New Wallpaper.'
              : app.pair
                ? 'Next: set each one from the settings of its own device.'
                : app.device.kind === 'iphone'
                  ? 'Next: open it on your iPhone, save it to Photos, then Share, Use as Wallpaper.'
                  : app.device.kind === 'android'
                    ? 'Next: open it in your gallery and choose Set as wallpaper.'
                    : 'Next: choose it in your wallpaper settings.';
      app.saved = `<p class="ok"><b>${out.length > 1 ? 'Both saved' : 'Saved'}, ${size}</b><br/>${next}</p><p><button type="button" class="link" data-do="link">Copy a link to this design</button></p>`;
      say(`${out.length > 1 ? 'Both files' : store.def.name} saved, ${size}`);
    } catch (e) {
      if (e instanceof ex.Cancelled) say('Export cancelled. Nothing was saved.');
      else {
        console.error(e);
        say(
          e instanceof Error && /browser/.test(e.message)
            ? e.message
            : 'The export stopped before it finished. Try a smaller size.',
        );
      }
    } finally {
      job = null;
      stage.hold = false;
      sweep(0);
      stage.poke();
      if (app.mode === 'export') buildExport();
    }
  }
  addEventListener('beforeunload', (e) => {
    if (job) e.preventDefault();
  });

  /* ---------- Modes ---------- */

  /** Stop time without ceremony. Opening a panel is a way of choosing the moment, and only Play starts it again. */
  function holdStill() {
    if (!stage.playing) return;
    stage.stop();
    faceplate();
  }
  let moment: number | null = null;
  function go(mode: Mode) {
    if (job) {
      say('An export is running. Cancel it first.');
      return;
    }
    land();
    const was = app.mode;
    if (mode === was) return;
    if (mode !== 'explore') {
      if (stage.playing && moment !== null) stage.phase = moment;
      holdStill();
      app.browsing = false;
    }
    moment = null;
    // Preview and Save are looked into from somewhere, and closing them leads back there.
    if ((mode === 'frame' || mode === 'export') && !(was === 'frame' && mode === 'export'))
      app.from = was === 'export' ? app.from : was;
    if (mode === 'frame' && !app.aimed) {
      app.aimed = true;
      if (shapeOfDevice(app.device) === 'wide' && app.device.kind !== 'duo') app.device = phoneFor();
    }
    if (mode === 'export') {
      app.saved = null;
      if (was !== 'export') app.pair = app.device.kind === 'duo';
    }
    if (trial) {
      gsap.killTweensOf(trial);
      trial = null;
    }
    app.mode = mode;
    body.dataset.mode = mode;
    body.classList.remove('settled');
    panel.classList.remove('folded');
    document
      .querySelectorAll('[data-go]')
      .forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.go === mode)));
    write($('#hub [data-go=frame]'), mode === 'frame' ? 'Close' : 'Preview');
    const seen: Promise<unknown> = framing()
      ? Promise.all((app.pair && mode === 'export' ? pairOf() : [app.device]).map(firstCrop))
      : Promise.resolve();
    void seen.then(() => {
      if (app.mode !== mode) return;
      paintRoom();
      build();
      relayout();
      chooseScale();
      lower();
      // First the crop, then the clock settles over it.
      setTimeout(() => body.classList.add('settled'), stage.reduced ? 0 : 620);
      if (!panel.hidden && !stage.reduced) {
        gsap.killTweensOf(panel);
        gsap.fromTo(panel, small() ? { y: 60, autoAlpha: 0 } : { x: 90, autoAlpha: 0 }, {
          x: 0,
          y: 0,
          autoAlpha: 1,
          duration: 0.6,
          ease: 'expo.out',
          clearProps: 'transform',
        });
      }
      // Judged before the clock fades in, so it never appears in the last picture's colour and then changes.
      judgeSoon(0);
    });
    sound.detent();
  }
  /** Close what is open and return to where it was opened from, on the same frame. */
  function leave() {
    if (job) {
      job.abort();
      return;
    }
    go(app.mode === 'frame' || app.mode === 'export' ? (app.from === app.mode ? 'explore' : app.from) : 'explore');
  }
  function open(doc: Doc, phase?: number) {
    land();
    const i = indexOf(doc.art);
    const from = store.current.art;
    store.docFor(doc.art);
    if (from !== doc.art) stage.goTo(i);
    store.set(copyDoc(doc));
    store.commit();
    if (phase !== undefined) {
      stage.phase = phase;
      holdStill();
      app.browsing = false;
    }
    title();
    landed();
    chooseScale();
  }
  document.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => {
    // The moment that counts is the one on screen when the finger came down.
    b.addEventListener('pointerdown', () => {
      moment = stage.phase;
    });
    b.addEventListener('click', () => (b.dataset.go === app.mode ? leave() : go(b.dataset.go as Mode)));
  });
  $('#mark').addEventListener('click', () => {
    if (app.mode !== 'explore') go('explore');
  });

  /** The line under the title: where this piece sits, or what the ring does now that time has stopped. */
  let said = '';
  function caption() {
    const i = behind,
      two = (n: number) => String(n).padStart(2, '0');
    const held = !stage.playing;
    const line =
      held && !app.browsing
        ? `Turn to find a frame<button type="button" class="back">Browse artworks</button>`
        : `${two(i + 1)} / ${ARTS.length} · Generative wallpaper${held ? `<button type="button" class="back">${stampText()}</button>` : ''}`;
    if (line !== said) {
      said = line;
      $('#line').innerHTML = line;
    }
    // On a wide screen the same way out stands beside the timeline in every mode.
    $('#browse').hidden = !held;
    write($('#browse'), app.mode === 'explore' && app.browsing ? stampText() : 'Browse artworks');
  }
  const stampText = () => `Back to ${(wrap(stage.phase, 1) * store.def.loop).toFixed(1)} s`;
  const browse = () => {
    if (job) {
      say('An export is running. Cancel it first.');
      return;
    }
    if (app.mode === 'explore') {
      app.browsing = !app.browsing;
      chooseScale();
      return;
    }
    // Out of any panel, straight to the collection, with the moment still held.
    go('explore');
    app.browsing = true;
    chooseScale();
  };
  $('#line').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.back')) browse();
  });
  // After a click the space bar should still mean Freeze and Play.
  $('#browse').addEventListener('click', (e) => {
    if (e.detail) (e.currentTarget as HTMLElement).blur();
    browse();
  });

  function title(animate = true) {
    const nm = $('#name');
    document.title = `${store.def.name}, Wallshader`;
    // While the picture is changing, the circle brings the title along.
    if (stage.turning) {
      sync();
      return;
    }
    behind = indexOf(store.current.art);
    write(nm, store.def.name);
    paintRoom();
    caption();
    if (animate && !stage.reduced) {
      // The letters open out as they arrive. Scaling them looks the same at this speed as widening the type, which would lay it out on every frame.
      gsap.fromTo(
        nm,
        { opacity: 0, x: 46, scaleX: 0.76 },
        { opacity: 1, x: 0, scaleX: 1, duration: 0.9, ease: 'expo.out', overwrite: true },
      );
      gsap.fromTo(
        '#line',
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.6, delay: 0.16, ease: 'power3.out', overwrite: true },
      );
    }
    sync();
  }
  stage.onSettle = (i) => {
    land();
    app.turned = true;
    try {
      localStorage.setItem('wallshader.turned', '1');
    } catch {
      /* storage unavailable */
    }
    store.browse(ARTS[i].id);
    stage.relax();
    title();
    if (app.mode !== 'explore') build();
    chooseScale();
    judgeSoon();
  };

  /** Where the title stands, seen from the dial's centre: the circle has half covered it at this radius. Known from the stylesheet, never asked for. */
  const titleAt = () => {
    const l = stage.layout,
      s = small(),
      size = s ? clamp(win.w * 0.16, 48, 84) : clamp(win.w * 0.064, 44, 104);
    return Math.hypot(
      l.cx - (s ? 18 : 26) - size * 1.5,
      l.cy - win.h + (s ? 214 : win.w > 1800 ? 131 : 239) + size * 0.45,
    );
  };
  let posed = -1,
    trailing = false;
  /** Everything outside the picture that changes with the piece, set by where the circle is: the title and the colours of the dial. */
  function follow() {
    const { from, to, way, go, r } = stage.front(),
      l = stage.layout,
      one = wrap(from),
      two = wrap(to);
    const at = titleAt(),
      passed = go > 0 && r > at,
      now = passed ? two : one;
    if (behind !== now) {
      behind = now;
      write($('#name'), ARTS[now].name);
      caption();
      paintRoom(store.docFor(ARTS[now].id));
    }
    if (app.mode === 'explore')
      dial.tone = toneBetween(toneOf(store.docFor(ARTS[one].id)), toneOf(store.docFor(ARTS[two].id)), go);
    // The old title is carried off as the circle comes towards it, and the new one is carried in behind, the way the dial turns.
    const away = passed ? 0 : go > 0 ? clamp((r - l.R) / (at - l.R), 0, 1) : 0;
    const near = passed ? 1 - clamp((r - at) / ((Math.hypot(l.cx, l.cy) - l.R) * 0.5), 0, 1) : 0;
    const e = passed ? near ** 3 : away ** 2;
    const pose = (passed ? 2 - e : e) * way;
    if (pose === posed) return;
    posed = pose;
    const nm = $('#name'),
      line = $('#line');
    gsap.killTweensOf([nm, line]);
    nm.style.opacity = line.style.opacity = String(1 - e);
    nm.style.transform = passed
      ? `translateX(${(46 * way * e).toFixed(2)}px) scaleX(${(1 - 0.2 * e).toFixed(4)})`
      : `translateX(${(-34 * way * e).toFixed(2)}px)`;
    line.style.transform = `translateX(${((passed ? 26 : -20) * way * e).toFixed(2)}px)`;
  }

  /* ---------- Shutter ---------- */

  function sweep(v: number) {
    sweepAt = v;
    gauge.draw(wrap(stage.phase, 1), v, tone);
  }
  /** The moment under the finger, on digits that slide. One label for times under ten seconds and a wider one for the rest. */
  const stamps = ['', '12'].map((tens) => {
    const el = $('#stamp').appendChild(document.createElement('span'));
    const digits = [tens, '0123456789', '.', '0123456789', '0123456789', ' s'].map((d) => {
      if (d.length < 2 || d === ' s') {
        el.append(d);
        return () => {};
      }
      return reel(el.appendChild(document.createElement('span')), d.split(''));
    });
    return (hundredths: number) => {
      digits[0](Math.floor(hundredths / 1000) - 1);
      digits[1](Math.floor(hundredths / 100) % 10);
      digits[3](Math.floor(hundredths / 10) % 10);
      digits[4](hundredths % 10);
    };
  });
  function stamp(seconds: number) {
    const n = Math.round(seconds * 100),
      long = n >= 1000;
    $('#stamp').classList.toggle('long', long);
    stamps[+long](n);
  }
  function shutter() {
    if (job) return;
    if (stage.playing) {
      stage.freeze();
      app.browsing = false;
    } else {
      stage.release();
      app.browsing = true;
    }
    faceplate();
    chooseScale();
    sync();
    judgeSoon(300);
  }
  function faceplate() {
    const live = stage.playing;
    body.classList.toggle('frozen', !live);
    $('#shutter').setAttribute('aria-label', live ? 'Freeze' : 'Play');
    $('#shutter').title = live ? 'Hold this frame (Space)' : 'Let it move again (Space)';
  }
  // Freeze on the way down, so the frame that is kept is the frame that was seen.
  let pressedAt = -1e9;
  $('#shutter').addEventListener('pointerdown', (e) => {
    if (e.button === 0 && stage.playing && !job) {
      pressedAt = e.timeStamp;
      shutter();
    }
  });
  $('#shutter').addEventListener('click', (e) => {
    if (e.detail && pressedAt > 0) {
      pressedAt = -1e9;
      return;
    }
    shutter();
  });
  addEventListener('pointercancel', () => {
    pressedAt = -1e9;
  });

  stage.onFrame = () => {
    const L = store.def.loop,
      ph = wrap(stage.phase, 1);
    const scrubbing = (dial.hot && onTime()) || (gesture?.mode === 'scrub' && gesture.moved > 6);
    if (body.classList.contains('scrubbing') !== scrubbing) body.classList.toggle('scrubbing', scrubbing);
    // Only while it can be seen.
    if (scrubbing) stamp(ph * L);
    if (!stage.playing && !job && sweepAt !== ph) sweep(ph);
    else if (stage.playing && sweepAt && !job) sweep(0);
    const turning = stage.turning;
    if (turning || trailing || behind !== wrap(Math.round(stage.x))) follow();
    trailing = turning;
    gauge.draw(ph, sweepAt, dial.tone);
    dial.draw();
    // Another artwork or another moment may or may not be a favourite. Asked once it has come to rest.
    if (!turning && !scrubbing && quickFor !== quickKey()) syncQuick();
  };

  /* ---------- Hands on the picture ---------- */

  /** Where a finger came down while the controls were hidden. Lifting it in place brings them back. */
  let unveil: { x: number; y: number } | null = null;
  const touches = new Map<string | number, { x: number; y: number }>();
  let gesture: null | {
    mode: 'turn' | 'scrub' | 'place' | 'crop';
    rect: Rect;
    shape: Shape;
    x0: number;
    a0: number;
    sx: number;
    x: number;
    y: number;
    moved: number;
    t: number;
    vel: number;
    dist: number;
    ang: number;
    device: Device;
  } = null;
  let lastTap = 0;
  const rectAt = (x: number, y: number): { rect: Rect; shape: Shape; device: Device } => {
    if (stage.pair) {
      const b = stage.pair.b;
      const inB = x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
      return { rect: inB ? b : stage.pair.a, shape: inB ? 'tall' : 'wide', device: pairOf()[inB ? 1 : 0] };
    }
    return {
      rect: onCanvas() && canvas() >= 1 ? cropRect(app.device) : stage.layout,
      shape: shapeOf(canvas()),
      device: app.device,
    };
  };
  /** A screen cut from a wide canvas is placed by moving the cut; anything else by moving the picture. */
  const cuts = (d: Device) => framing() && canvas() >= 1 && !composedApart(aspectOf(d), canvas());
  const framingOf = (at: { shape: Shape; device: Device }) =>
    store.current.framing[
      framing() && composedApart(aspectOf(at.device), canvas()) ? slotOfDevice(at.device) : shapeOf(canvas())
    ];
  /** Move or resize a cut, in shares of the canvas. */
  function nudge(d: Device, dx: number, dy: number, zoom = 1) {
    const c = { ...cropFor(d) };
    c.x += dx;
    c.y += dy;
    c.s *= zoom;
    store.current.crop[slotOfDevice(d)] = settleCrop(c);
    Object.assign(part, partFor());
    store.touch();
    place(true);
  }
  /** While the desktop of a pair is being placed, the phone steps out of its way. */
  function apart(on: boolean) {
    if (aparted === on || (on && !stage.pair)) return;
    aparted = on;
    body.classList.toggle('apart', on);
    gsap.to(stage.pairFade, {
      v: on ? 0 : 1,
      duration: stage.reduced ? 0 : 0.3,
      overwrite: true,
      onUpdate: () => stage.poke(),
    });
    place();
  }
  const bearing = (x: number, y: number) => Math.atan2(x - stage.layout.cx, stage.layout.cy - y);
  const pinch = () => {
    const [a, b] = [...touches.values()];
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      ang: Math.atan2(b.y - a.y, b.x - a.x),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  };
  art.addEventListener('contextmenu', (e) => e.preventDefault());
  art.addEventListener('pointerdown', (e) => {
    if (app.zen) {
      gesture = null;
      unveil = { x: e.clientX, y: e.clientY };
      return;
    }
    if (job) return;
    art.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    wake();
    land();
    const at = rectAt(e.clientX, e.clientY);
    if (touches.size === 2) {
      if (gesture?.mode === 'turn') {
        stage.dragging = false;
        stage.settle();
      }
      const p = pinch();
      gesture = {
        mode: 'place',
        ...at,
        x0: 0,
        a0: 0,
        sx: 0,
        x: p.x,
        y: p.y,
        moved: 99,
        t: e.timeStamp,
        vel: 0,
        dist: p.dist,
        ang: p.ang,
      };
      if (cuts(at.device)) gesture.mode = 'crop';
      return;
    }
    if (touches.size > 2) return;
    // On a held frame a drag moves through time, never to another artwork.
    const mode = app.mode === 'explore' ? (onTime() ? 'scrub' : 'turn') : cuts(at.device) ? 'crop' : 'place';
    gesture = {
      mode,
      ...at,
      x0: stage.x,
      a0: bearing(e.clientX, e.clientY),
      sx: e.clientX,
      x: e.clientX,
      y: e.clientY,
      moved: 0,
      t: e.timeStamp,
      vel: 0,
      dist: 0,
      ang: 0,
    };
  });
  art.addEventListener('pointermove', (e) => {
    if (app.zen) return;
    wake();
    const g = gesture;
    if (!g || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const f = framingOf(g);
    if (framing() && g.moved > 4) {
      body.classList.add('placing');
      if (g.shape === 'wide') apart(true);
    }
    const unit = 2 / Math.min(g.rect.w, g.rect.h);
    if (touches.size >= 2) {
      const p = pinch();
      if (g.mode === 'crop') {
        nudge(g.device, 0, 0, g.dist / p.dist);
        Object.assign(g, p);
        return;
      }
      f.zoom = clamp(f.zoom * (p.dist / g.dist), 0.4, 3.2);
      f.turn -= Math.atan2(Math.sin(p.ang - g.ang), Math.cos(p.ang - g.ang));
      f.x = clamp(f.x + (p.x - g.x) * unit, -3, 3);
      f.y = clamp(f.y - (p.y - g.y) * unit, -3, 3);
      Object.assign(g, p);
      store.touch();
      return;
    }
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    g.moved += Math.abs(dx) + Math.abs(dy);
    if (g.mode === 'turn') {
      if (g.moved < 6 && !stage.dragging) return;
      stage.dragging = true;
      const x = g.x0 - (bearing(e.clientX, e.clientY) - g.a0) / stage.slot;
      const dt = Math.max(1, e.timeStamp - g.t);
      g.vel = g.vel * 0.7 + ((x - stage.x) / dt) * 300;
      stage.x = x;
      g.t = e.timeStamp;
      stage.poke();
    } else if (g.mode === 'place') {
      f.x = clamp(f.x + dx * unit, -3, 3);
      f.y = clamp(f.y - dy * unit, -3, 3);
      store.touch();
    } else if (g.mode === 'scrub') {
      if (g.moved < 6) return;
      // The picture follows the finger as the ring would: back to the left edge of time, on to the right.
      stage.phase -= dx / (stage.layout.R * time.pitch) / store.def.loop;
      stage.poke();
    } else {
      const b = cutOf(cropFor(g.device), aspectOf(g.device));
      nudge(g.device, (-dx / g.rect.w) * b.w, (-dy / g.rect.h) * b.h);
    }
    g.x = e.clientX;
    g.y = e.clientY;
  });
  const lift = (e: PointerEvent) => {
    if (app.zen) {
      if (unveil && e.type === 'pointerup' && Math.hypot(e.clientX - unveil.x, e.clientY - unveil.y) < 10) zen(false);
      unveil = null;
      return;
    }
    if (!touches.delete(e.pointerId)) return;
    const g = gesture;
    if (!g) return;
    if (touches.size) {
      const [p] = touches.values();
      g.x = p.x;
      g.y = p.y;
      if (g.mode !== 'crop') g.mode = 'place';
      return;
    }
    gesture = null;
    body.classList.remove('placing');
    apart(false);
    if (g.mode === 'turn' && stage.dragging) {
      stage.dragging = false;
      const from = Math.round(g.x0),
        d = stage.x - from;
      const flick = Math.abs(g.vel) > 0.12 && e.timeStamp - g.t < 80;
      // High on the picture a long swipe is a small angle, so distance across the screen counts too.
      const far = Math.abs(d) > 0.3 || Math.abs(e.clientX - g.sx) > win.w * 0.22;
      stage.target = from + (far || flick ? Math.sign(far ? d : g.vel) * Math.max(1, Math.round(Math.abs(d))) : 0);
      stage.settle();
    } else if (g.moved < 6) {
      // While a wallpaper is being judged or changed, a tap clears everything else away. Elsewhere a double tap stops or starts time.
      if (app.mode === 'frame' || app.mode === 'create') zen(true);
      else if (e.timeStamp - lastTap < 320) {
        shutter();
        lastTap = 0;
      } else lastTap = e.timeStamp;
    } else if (g.mode === 'scrub') {
      body.classList.remove('scrubbing');
      afterScrub();
    } else {
      store.commit();
      place();
      judgeSoon(0);
      if (app.mode === 'create') drawThumbs();
    }
  };
  art.addEventListener('pointerup', lift);
  art.addEventListener('pointercancel', lift);
  let wheelAcc = 0,
    wheelAt = 0;
  /** One push turns one piece. After it, the scrolling a trackpad adds by itself is let run out: only a fresh push, or the next notch of a wheel, counts. */
  let coasting = false,
    lastPush = 0;
  art.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (app.zen || job) return;
      wake();
      land();
      const at = rectAt(e.clientX, e.clientY);
      if (app.mode === 'explore' && !e.ctrlKey) {
        if (e.timeStamp - wheelAt > 260) {
          wheelAcc = 0;
          coasting = false;
          lastPush = 0;
        }
        wheelAt = e.timeStamp;
        if (onTime()) {
          stage.phase += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / 900 / store.def.loop;
          stage.poke();
          afterScrub();
          return;
        }
        const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY,
          size = Math.abs(by);
        // A push made while the next picture is still coming in does nothing. Once it is nearly in place, a fresh one counts.
        if (Math.abs(stage.target - stage.x) > 0.08) {
          lastPush = size;
          return;
        }
        if (coasting && (size > lastPush * 1.15 + 1 || (size >= 100 && size === lastPush))) {
          coasting = false;
          wheelAcc = 0;
        }
        lastPush = size;
        if (coasting) return;
        wheelAcc += by;
        if (Math.abs(wheelAcc) > 60) {
          stage.turn(Math.sign(wheelAcc));
          wheelAcc = 0;
          coasting = true;
        }
        return;
      }
      const k = Math.exp(-e.deltaY * 0.0016);
      if (cuts(at.device)) nudge(at.device, 0, 0, 1 / k);
      if (at.shape === 'wide') apart(true);
      if (!cuts(at.device)) {
        const f = framingOf(at);
        f.zoom = clamp(f.zoom * k, 0.4, 3.2);
        store.touch();
      }
      settleWheel();
    },
    { passive: false },
  );
  let wheelEnd = 0;
  const settleWheel = () => {
    clearTimeout(wheelEnd);
    wheelEnd = window.setTimeout(() => {
      apart(false);
      store.commit();
      place();
      judgeSoon(0);
    }, 300);
  };

  /* ---------- Tools ---------- */

  let toastT = 0;
  function say(msg: string, act?: { label: string; run: () => void }) {
    const t = $('#toast');
    t.textContent = msg;
    if (act) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = act.label;
      b.addEventListener('click', () => {
        t.classList.remove('show');
        act.run();
      });
      t.append(b);
    }
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = window.setTimeout(() => t.classList.remove('show'), act ? 5000 : 3200);
  }
  function afterJump(done: boolean) {
    if (!done) return;
    if (trial) {
      gsap.killTweensOf(trial);
      trial = null;
    }
    const i = indexOf(store.current.art);
    if (i !== wrap(Math.round(stage.target))) stage.goTo(i);
    adopt(store.current);
    Object.assign(part, partFor());
    paintRoom();
    title(false);
    build();
    place();
    chooseScale();
    judgeSoon(400);
  }
  const tools = {
    undo: () => {
      land();
      afterJump(store.undo());
    },
    redo: () => {
      land();
      afterJump(store.redo());
    },
    kept: () => go('kept'),
    shuffle: async () => {
      if (job) return;
      sound.detent();
      // Roll a few, look at each, keep the first that is neither flat nor blown out.
      let pick = randomise(aim());
      for (let i = 0; i < 5; i++) {
        const px = await engine.sample(lookOf(pick, canvas()), stage.phase, win.w, win.h, [0.2, 0.2, 0]);
        const s = stats(px, 0, 1, 0, 1);
        const range = Math.sqrt(s.hi) - Math.sqrt(s.lo);
        if (range > 0.16 && s.mid < 0.86) break;
        pick = randomise(aim());
      }
      blend(pick);
    },
    keep: () => {
      land();
      const added = store.toggleFavourite(heldPhase());
      sound.detent();
      say(
        added
          ? stage.playing
            ? 'Added to favourites, with its colours and shape.'
            : 'Added to favourites, with this exact frame.'
          : 'Removed from favourites',
        added && app.mode !== 'kept' ? { label: 'View', run: tools.kept } : undefined,
      );
      if (app.mode === 'kept') build();
    },
    link: async () => {
      if ((window as any).claude?.use) {
        say('This preview cannot carry a link. Add it to your favourites instead.');
        return;
      }
      const url = `${location.origin}${location.pathname}#w=${encodeDoc(store.current, stage.playing ? undefined : wrap(stage.phase, 1))}`;
      try {
        await navigator.clipboard.writeText(url);
        say(
          stage.playing
            ? 'Link copied. It opens exactly this artwork.'
            : 'Link copied. It opens on exactly this frame.',
        );
      } catch {
        history.replaceState(null, '', url);
        say('The link is in the address bar, ready to copy.');
      }
    },
    sound: () => {
      const on = sound.toggle();
      $('#t-sound span').textContent = on ? 'Turn sound off' : 'Turn sound on';
      say(on ? 'Sound on' : 'Sound off');
    },
    hide: () => zen(true),
  };
  const menu = $('#menu'),
    menuButton = $('#more');
  const showMenu = (on: boolean) => {
    menu.hidden = !on;
    menuButton.setAttribute('aria-expanded', String(on));
    if (on) sync();
  };
  menuButton.addEventListener('click', () => {
    showMenu(!!menu.hidden);
    if (!menu.hidden) $('button', menu).focus({ preventScroll: true });
  });
  addEventListener(
    'pointerdown',
    (e) => {
      if (!menu.hidden && !(e.target as HTMLElement).closest('#menu, #more')) showMenu(false);
    },
    true,
  );
  for (const id of ['kept', 'keep', 'link', 'sound', 'hide'] as const)
    $(`#t-${id}`).addEventListener('click', () => {
      showMenu(false);
      void tools[id]();
    });

  for (const [id, run] of [
    ['undo', tools.undo],
    ['keep', tools.keep],
    ['random', tools.shuffle],
  ] as const)
    $(`#q-${id}`).addEventListener('click', (e) => {
      // After a click the space bar should still mean Freeze and Play.
      if (e.detail) (e.currentTarget as HTMLElement).blur();
      void run();
    });

  let veiled: HTMLElement | null = null,
    shown1 = false;
  $('#show').addEventListener('click', () => zen(false));
  function zen(on: boolean) {
    if (app.zen === on) return;
    const held = document.activeElement as HTMLElement | null,
      keys = held?.matches(':focus-visible');
    app.zen = on;
    if (on) {
      tryOn(null);
      veiled = held;
    }
    body.classList.toggle('zen', on);
    $('#show').hidden = !on;
    // Keyboard and screen reader users get a button in place of the ones that went.
    if (on && keys) $('#show').focus({ preventScroll: true });
    if (!on && document.activeElement === document.body) veiled?.focus?.({ preventScroll: true });
    if (on && !shown1) {
      shown1 = true;
      say(
        matchMedia('(pointer: coarse)').matches
          ? 'Tap to bring the controls back.'
          : 'Click or press Escape to bring the controls back.',
      );
    }
    lower();
    if (!on) wake();
  }
  /** The ring sinks when nothing needs it: hidden controls, or a sheet on a small screen. */
  function lower() {
    const v =
      app.zen || (small() && (app.mode === 'create' || app.mode === 'export' || app.mode === 'kept'))
        ? 0
        : body.classList.contains('idle')
          ? 0.62
          : 1;
    dial.canvas.style.pointerEvents = v ? '' : 'none';
    gsap.to(dial.rise, {
      v,
      duration: stage.reduced ? 0 : 0.7,
      ease: v ? 'expo.out' : 'power3.inOut',
      overwrite: true,
      onUpdate: () => dial.draw(),
    });
  }

  addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement;
    if (el.matches?.('input[type=number]')) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'z') {
      e.preventDefault();
      tools[e.shiftKey ? 'redo' : 'undo']();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (app.zen) {
      if (k === 'h' || k === 'escape') zen(false);
      else if (k === ' ') {
        e.preventDefault();
        shutter();
      }
      return;
    }
    if (k === 'escape') {
      if (job) job.abort();
      else if (!menu.hidden) {
        showMenu(false);
        menuButton.focus();
      } else if (app.mode !== 'explore') leave();
      return;
    }
    if (k === ' ' && !el.matches?.('button, input')) {
      e.preventDefault();
      shutter();
      return;
    }
    if (el.matches?.('input') || el.closest?.('#menu')) return;
    const arrow = (
      { arrowright: [1, 0], arrowleft: [-1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<
        string,
        [number, number]
      >
    )[k];
    if (arrow && e.shiftKey && framing() && !pairOn() && cuts(app.device)) {
      e.preventDefault();
      const way = -0.01;
      nudge(app.device, arrow[0] * way, arrow[1] * way);
      settleWheel();
      return;
    }
    if (arrow?.[0]) {
      e.preventDefault();
      dial.scale.step(arrow[0]);
      dial.aria();
      wake();
      return;
    }
    const act: Record<string, () => void> = {
      r: () => void tools.shuffle(),
      k: tools.keep,
      l: () => void tools.link(),
      m: tools.sound,
      h: tools.hide,
      c: () => (app.mode === 'create' ? leave() : go('create')),
      p: () => (app.mode === 'frame' ? leave() : go('frame')),
      s: () => go('export'),
    };
    if (act[k]) {
      act[k]();
      wake();
    }
  });

  /* ---------- Getting out of the way ---------- */

  let idleT = 0;
  function wake() {
    if (app.zen) return;
    stage.poke();
    if (body.classList.contains('idle')) {
      body.classList.remove('idle');
      lower();
    }
    clearTimeout(idleT);
    idleT = window.setTimeout(() => {
      if (
        app.mode !== 'explore' ||
        !app.turned ||
        !stage.playing ||
        gesture ||
        !menu.hidden ||
        document.activeElement?.matches(':focus-visible')
      )
        return;
      body.classList.add('idle');
      lower();
    }, 12_000);
  }
  addEventListener('pointermove', wake, { passive: true });
  addEventListener('keydown', wake);

  store.on(() => sync());
  addEventListener('resize', () => {
    stage.resize();
    adopt(store.current);
    relayout(false);
    chooseScale();
    lower();
    dial.draw(true);
    judgeSoon();
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
    stage.reduced = e.matches;
  });

  /* ---------- Opening ---------- */

  stage.resize();
  Object.assign(stage.layout, target());
  place();
  paintRoom();
  body.dataset.busy = '';
  await document.fonts.load('600 17px "Mona Sans Variable"').catch(() => {});
  faceplate();
  chooseScale();
  stage.start();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  body.classList.remove('boot');
  title();
  lower();
  gsap.fromTo(
    ['#top', '#hub', '#quick'],
    { opacity: 0 },
    { opacity: 1, duration: 0.8, delay: 0.5, clearProps: 'opacity' },
  );
  judgeSoon(150);
  wake();
  (window as any).__wallshader = { stage, store, engine, app, go, dial, part };
}

void boot();
