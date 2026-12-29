import gsap from 'gsap';
import { ARTS } from '../arts';
import { popup } from './popup';
import { PICTURES } from '../arts/pictures';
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
import { Stage, toneBetween, toneOf, wrap, type Layout, type Panel, type Scene } from './stage';
import { SHIFT, back, below, between as momentBetween, ramp, settle, type Body, type Cut, type Moment } from './shift';
import { unlock } from './unlock';
import { BLEED, fold, type Face } from './fold';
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

type Mode = 'explore' | 'create' | 'export' | 'kept';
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
  /** Where closing the save panel leads. */
  from: 'explore' as Mode,
  device: own,
  view: 'lock' as Overlay,
  pair: false,
  /** Of two screens saved together, the one the controls act on: the desktop, 0, or the phone, 1. */
  side: 1 as 0 | 1,
  group: 'shape' as Group,
  turned: false,
  kind: 'still' as 'still' | 'loop' | 'live',
  still: 'image/png' as StillType,
  container: 'mp4' as Container,
  seconds: 10,
  fps: 30,
  clipScale: 1080,
  saved: null as string | null,
  /** When it was saved, and exactly what, so the panel stops saying so once the picture has moved on. */
  savedAt: 0,
  savedFor: '',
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
      '<div class="stop"><div><h2>This browser cannot draw Shaderframe</h2><p>It needs WebGPU or WebGL 2. Try a current version of Chrome, Edge, Safari or Firefox, and check that hardware acceleration is on.</p></div></div>';
    return;
  }
  // A lost graphics device cannot be revived in place. Reopen once on WebGL 2, with the artwork intact.
  engine.renderer.onDeviceLost = (info: unknown) => {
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
    () => {
      if (!stage.turning) return null;
      const { from, to, way, f } = stage.front();
      return { from: scaleOf(wrap(from)), to: scaleOf(wrap(to)), way, f, pitch: gear };
    },
  );
  stage.sunk = () => dial.drop();
  stage.geared = () => gear;
  if (incoming?.phase !== undefined) {
    stage.phase = incoming.phase;
    stage.stop();
  }

  /* ---------- Layout ---------- */

  const hump = () => (small() ? 152 : 160);
  const PANEL = 360;
  const aside = () => (small() || app.mode === 'explore' ? 0 : PANEL);
  /** The buttons used again and again stand in a column on the right where there is height for it, and in a row over the dial elsewhere. As in the CSS. */
  const column = () => !small() && win.h >= 600;
  const aspectOf = (d: Device) => d.w / d.h;
  const framing = () => app.mode === 'export';
  /** A folding phone also saves two files, but it is one object: it is shown closed or open, never as two phones. */
  const pairOn = () => app.pair && framing() && app.device.kind !== 'duo';
  const pairPhone = () => (app.device.kind === 'android' ? app.device : phoneFor());
  /** Two screens saved together, the broad one first: the two halves of a folding phone, or a desktop and a phone. */
  const pairOf = (): [Device, Device] =>
    app.device.kind === 'duo' ? [device('duo-open'), device('duo')] : [device('desktop'), pairPhone()];
  /**
   * On a wide window one screen is previewed on the canvas itself, with the rest of the picture grey around it. On an upright one it is an object
   * in the room, small enough to be seen whole over the sheet. With the controls hidden, a phone takes the whole of the phone it is seen on.
   */
  const onCanvas = () =>
    framing() &&
    !pairOn() &&
    (canvas() >= 1 ||
      (app.zen &&
        app.device.kind !== 'duo' &&
        shapeOfDevice(app.device) === 'tall' &&
        aspectOf(app.device) < canvas() * 1.2));
  /** The free part of the window while a wallpaper is being saved: under the header, and over the sheet or the row of buttons. */
  const zone = () => {
    const top = small() ? 68 : 78,
      foot = small() ? Math.round(win.h * 0.5) + 14 : column() ? 48 : 92;
    return { x: 0, y: top, w: win.w - aside() - (column() ? 70 : 0), h: win.h - top - foot };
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
    // While a wallpaper is being saved the ring is sunk, and what is left of the window centres on the preview.
    const cx = framing() ? (W - aside()) / 2 : small() ? W / 2 : Math.min(W / 2, W - aside() - 176);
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
  function pairRects([desk, phone] = pairOf()): { a: Rect; b: Rect } {
    const a = zone();
    const pad = small() ? 14 : 48;
    // The phone reaches further than a desktop alone, and the column of buttons stands beside it.
    const area = { x: a.x + pad, y: a.y, w: a.w - pad * 2 - (column() ? 14 : 0), h: a.h };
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
      // The screen stands still, as large as fits, and the picture moves behind it.
      if (d.kind === 'duo' || shapeOfDevice(d) === 'wide') return stood(d);
      const a = zone(),
        w = a.h * aspectOf(d);
      return { x: a.x + (a.w - w) / 2, y: a.y, w, h: a.h, r: d.corner * w };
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
    firsts.set(firstKey(d), { ...best.c });
    store.absorb();
  }
  /** The screen being framed. */
  const subject = () => (pairOn() ? pairOf()[app.side] : app.device);
  /** Where each artwork was first cut for each screen, to know whether anyone has moved it since. */
  const firsts = new Map<string, Crop>();
  const firstKey = (d: Device) => `${store.current.art} ${slotOfDevice(d)}`;
  function framed(d: Device) {
    if (!cuts(d)) {
      const f = framingOf(hereNow());
      return !!(f.x || f.y || f.turn) || Math.abs(f.zoom - 1) > 0.005;
    }
    const c = store.current.crop[slotOfDevice(d)];
    if (!c) return false;
    const o = firsts.get(firstKey(d)) ?? startCrop(aspectOf(d), canvas());
    return Math.hypot(c.x - o.x, c.y - o.y) > 0.002 || Math.abs(c.s / o.s - 1) > 0.005;
  }
  const firstCrops = () => Promise.all((app.pair ? pairOf() : [app.device]).map(firstCrop));
  /** The part of the canvas shown in the main rectangle: its centre and height. Everything when nothing is framed. */
  const part = { x: 0.5, y: 0.5, h: 1 };
  /** What a screen is cut from: the middle and the height. */
  const cutFor = (d: Device): Cut => {
    const b = cutOf(cropFor(d), aspectOf(d));
    return { x: b.x + b.w / 2, y: b.y + b.h / 2, h: b.h };
  };
  /** The part of the picture that fills the window when this cut of it fills this rectangle. */
  const partAround = (c: Cut, p: Rect): Cut => {
    const k = c.h / p.h;
    return {
      x: c.x + ((win.w / 2 - p.x - p.w / 2) * k) / canvas(),
      y: c.y + (win.h / 2 - p.y - p.h / 2) * k,
      h: k * win.h,
    };
  };
  /** The other way round: what a rectangle shows of a picture that fills the window. */
  const cutUnder = (part: Cut, p: Rect): Cut => {
    const k = part.h / win.h;
    return {
      x: part.x - ((win.w / 2 - p.x - p.w / 2) * k) / canvas(),
      y: part.y - (win.h / 2 - p.y - p.h / 2) * k,
      h: p.h * k,
    };
  };
  const partFor = () => {
    // Fit the picture to the screen, and let the rest of it fill the window behind.
    if (onCanvas() && canvas() >= 1) return partAround(cutFor(app.device), cropRect(app.device));
    if (!framing() || onCanvas() || composedApart(aspectOf(app.device), canvas())) return { x: 0.5, y: 0.5, h: 1 };
    return cutFor(app.device);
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
    trial && doc === store.current && trial.doc.art === doc.art && app.mode === 'create'
      ? between(doc, trial.doc, trial.k)
      : doc;
  /** Whether one look can't be reached from another by sliding numbers: another arrangement, or another count of something. */
  const recast = (a: Doc, b: Doc) =>
    a.seed !== b.seed || store.def.params.some((p) => p.step && a.params[p.id] !== b.params[p.id]);
  stage.iris = (doc) => {
    if (!trip?.spot || trip.to.art !== doc.art) return null;
    const { from, to, k, inward, spot } = trip;
    return { ...spot, outer: inward ? to : from, inner: inward ? from : to, v: inward ? 1 - k : k };
  };
  /** What cannot be passed through in steps, such as a number of ribbons or the arrangement, melts from one picture into the other. */
  stage.melt = (doc) => {
    const t =
      trip ??
      (trial && trial.doc.art === doc.art && app.mode === 'create'
        ? { from: doc, to: trial.doc, k: trial.k, inward: false }
        : null);
    if (!t || t.to.art !== doc.art || t.k <= 0 || t.k >= 1) return null;
    if (!recast(t.from, t.to)) return null;
    return { a: between(t.from, t.to, t.k, t.from), b: between(t.from, t.to, t.k, t.to), v: t.k, inward: t.inward };
  };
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
    const before = cast;
    cast = framing() && !app.zen ? castNow() : null;
    if (animate && !stage.reduced && before && cast && named(before) !== named(cast)) return shift(before, cast);
    endShift();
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
    if (!time) {
      Object.assign(stage.layout, t);
      Object.assign(part, partFor());
      stage.dim.v = goal ? 1 : 0;
      if (stage.pair) {
        Object.assign(stage.pair.a, pairRects().a);
        Object.assign(stage.pair.b, pairRects().b);
        stage.pairFade.v = 1;
      }
      stage.poke();
      place();
    }
    // Shown on the whole of a phone's own screen: that needs no second frame.
    body.classList.toggle('full', onCanvas() && small() && app.device.kind !== 'duo');
    screens();
  }

  let aparted = false;
  /** A rounded hole in an endless sheet, as a clip path, or only what the hole takes out of it. */
  const holeIn = (r: { w: number; h: number }, p: Rect, g: number, taken = false) => {
    const x = p.x - g,
      y = p.y - g,
      w = p.w + g * 2,
      h = p.h + g * 2,
      c = p.r + g;
    return `path(evenodd, "${taken ? '' : `M-60 -60H${r.w + 60}V${r.h + 60}H-60Z`}M${x + c} ${y}h${w - 2 * c}a${c} ${c} 0 0 1 ${c} ${c}v${h - 2 * c}a${c} ${c} 0 0 1 ${-c} ${c}h${2 * c - w}a${c} ${c} 0 0 1 ${-c} ${-c}v${2 * c - h}a${c} ${c} 0 0 1 ${c} ${-c}Z")`;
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
  /** Keep what is on a stretched screen in proportion. A phone's furniture is measured in widths, a folding phone's and a computer's in heights. */
  function upright(s: HTMLElement, d: Device, sx: number, sy: number, odd: boolean) {
    const k =
      d.kind === 'duo' || d.kind === 'desktop' || d.kind === 'wide' ? sy : d.kind === 'tablet' ? Math.min(sx, sy) : sx;
    for (const it of s.firstElementChild?.children ?? [])
      style(it as HTMLElement, { scale: odd ? `${k / sx} ${k / sy}` : 'none' });
  }
  const laid = new Map<HTMLElement, Rect>();
  const carry = (r: Rect, g: Rect) => `translate(${r.x - g.x}px, ${r.y - g.y}px) scale(${r.w / g.w}, ${r.h / g.h})`;
  /**
   * Put everything where the layout says. Each screen is laid out once, where it will come to rest, and carried there by a transform.
   * While a finger holds it (`held`) it keeps the size it had, and is laid out again on letting go.
   * On the way from one shape to another, each thing on the screen keeps its place and its proportions, and the frame is drawn by hand.
   */
  function place(held = false) {
    if (shifting) return shifting.draw();
    const l = stage.layout;
    // The ring lets touches beside it through to the artwork. While it slides there is nothing to clip.
    style(dial.canvas, {
      'clip-path': bound ? 'none' : `circle(${l.R + 14}px at ${l.cx}px ${l.cy - (win.h - TALL)}px)`,
    });
    const centred = `calc(${l.cx}px - 50%) 0`;
    for (const id of ['#hub', '#stamp']) style($(id), { translate: centred });
    style($('#quick'), { translate: column() ? `${-aside()}px -50%` : centred });
    // The artworks stand over the dial, as far as the header leaves room.
    const mid = small() ? (framing() ? (win.w - 46) / 2 : win.w / 2) : Math.min(l.cx, win.w - aside() - 252);
    style($('#switch'), { translate: `calc(${mid}px - 50%) 0` });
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
    document.querySelectorAll<HTMLElement>('.screen:not(.ghost)').forEach((s, i) => {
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
      s.classList.toggle('chosen', pairOn() && i === app.side);
      upright(s, d, sx, sy, odd);
      if (odd && !bare) {
        const short = Math.min(r.w, r.h);
        edges.push({
          rect: r,
          bezel: d.bezel * short,
          rim: d.rim ? d.rim * short : 1.5,
          metal: pose ? '#222226' : mixHex('#08080a', tone.ink, 0.34),
          spine: pose === 'shut' ? 1 : 0,
        });
      }
      // The desktop's frame passes behind the phone. It is cut once, for where the two will stand.
      const p = stage.pair && !i && !aparted ? (bound?.[1] ?? stage.pair.b) : null;
      style(s, {
        'clip-path': p ? holeIn(g, { ...p, x: p.x - g.x, y: p.y - g.y }, pairOf()[1].bezel * p.w + 2) : 'none',
      });
    });
    rim.draw(edges);
    dial.draw();
  }
  /* ---------- From one device to another ---------- */

  /** The devices being shown: one, or a computer with a phone in front of it. */
  interface Cast {
    behind?: Device;
    front?: Device;
  }
  let cast: Cast | null = null;
  /** A computer stands behind a phone. So does anything with a composition of its own, which no phone is cut from. */
  const standsBehind = (d: Device) =>
    (shapeOfDevice(d) === 'wide' && d.kind !== 'duo') || composedApart(aspectOf(d), canvas());
  // Copies, because the size of a device can be edited.
  function castNow(): Cast {
    if (pairOn()) {
      const [behind, front] = pairOf();
      return { behind: { ...behind }, front: { ...front } };
    }
    return standsBehind(app.device) ? { behind: { ...app.device } } : { front: { ...app.device } };
  }
  const named = (c: Cast) => [c.behind, c.front].map((d) => d && `${d.id} ${d.w} ${d.h}`).join();

  function bodyOf(d: Device, r: Rect): Body {
    const side = Math.min(r.w, r.h);
    return {
      rect: { ...r, l: r.l ?? r.r },
      cut: composedApart(aspectOf(d), canvas()) ? { x: 0.5, y: 0.5, h: 1 } : cutFor(d),
      skin: {
        bezel: d.bezel * side,
        rim: d.rim ? d.rim * side : 1.5,
        dark: d.kind === 'duo' ? 1 : 0,
        spine: d.id === 'duo' ? 1 : 0,
      },
      quiet: store.current.framing[slotOfDevice(d)].quiet,
    };
  }
  /** How it all stands at rest. */
  function still({ behind, front }: Cast): Moment {
    const whole = { x: 0.5, y: 0.5, h: 1 },
      broad = canvas() >= 1;
    if (behind && front) {
      const p = pairRects([behind, front]),
        a = bodyOf(behind, p.a);
      return { part: broad ? partAround(a.cut, a.rect) : whole, a, b: bodyOf(front, p.b), lit: 1, bare: 1 };
    }
    const d = (behind ?? front)!,
      a = bodyOf(d, broad ? cropRect(d) : stood(d));
    return { part: broad ? partAround(a.cut, a.rect) : whole, a, b: null, lit: 1, bare: 0 };
  }

  /** A screen's furniture on its way: which of the two bodies carries it, and how strongly it shows at any point. */
  interface Layer {
    el: HTMLElement;
    d: Device;
    on: 'a' | 'b';
    at: Rect;
    seen: (t: number) => number;
  }
  let shifting: { now: Moment; t: number; draw: () => void; end: () => void } | null = null;
  const endShift = () => shifting?.end();
  stage.onTurn = () => landShift();
  /** Go straight to the end of a change of device. */
  function landShift() {
    if (shifting) relayout(false);
  }

  /**
   * One device becomes another in a single movement. A single screen changes its shape, its frame and its cut of the picture together. When a second
   * one joins, the one already there goes to its new place: a phone moves aside as the computer lights up behind it, and a computer steps back as a
   * phone rises in front. What was on the old screen is gone before its shape is wrong, and what is on the new one comes in as its shape is right.
   * It can be sent somewhere else at any moment, and goes there from where it is.
   */
  function shift(before: Cast, after: Cast) {
    const list = [...document.querySelectorAll<HTMLElement>('.screen:not(.ghost)')],
      ghosts = [...document.querySelectorAll<HTMLElement>('.ghost')],
      broad = canvas() >= 1;
    const from: Moment = shifting ? { ...shifting.now } : still(before),
      to = still(after),
      both = !!(after.behind && after.front);
    if (both && !from.b) {
      if (before.behind) from.b = below(to.b!, win.h);
      else {
        from.b = broad ? { ...from.a, cut: cutUnder(from.part, from.a.rect) } : from.a;
        from.a = back(to.a);
        from.lit = 0;
      }
    } else if (!both && from.b) {
      if (after.behind) to.b = below(from.b, win.h);
      else {
        to.b = to.a;
        to.a = back(from.a);
        to.lit = 0;
      }
    }
    const single = before.behind && before.front ? null : (before.behind ?? before.front)!,
      next = both ? null : (after.behind ?? after.front)!;
    // On an upright window a broad screen has a composition of its own, so one picture gives way to the other inside the moving shape.
    const apart = (d: Device) => composedApart(aspectOf(d), canvas()),
      melts = !broad && !!single && !!next && !from.b && apart(single) !== apart(next);
    if (melts) {
      if (apart(single!)) from.a = { ...from.a, cut: to.a.cut };
      else to.a = { ...to.a, cut: from.a.cut };
    }

    /* What was on the screens is handed to the ghosts, and what will be on them is laid out where it comes to rest. */
    const wasPair = !!(before.behind && before.front),
      layers: Layer[] = [];
    const old = (wasPair ? [before.behind!, before.front!] : [single!]).map((d, i) => ({
      d,
      on: (wasPair ? (i ? 'b' : 'a') : from.b && before.front ? 'b' : 'a') as 'a' | 'b',
      node: list[i].firstElementChild as HTMLElement | null,
      html: filled.get(list[i]) ?? '',
      inked: list[i].classList.contains('inked'),
      hole: wasPair && !i,
      at: laid.get(list[i]) ?? from.a.rect,
      clip: list[i].style.clipPath,
      covered: '' as '' | 'coming' | 'going',
      seen: shifting ? +(((list[i].firstElementChild as HTMLElement | null)?.style.opacity || 1) as number) : 1,
    }));
    const run = shifting;
    if (run) gsap.killTweensOf(run);
    for (const o of old) o.node?.remove();
    for (const el of list) filled.delete(el);
    for (const el of ghosts) el.replaceChildren();
    screens();
    const ends = both ? pairRects([after.behind!, after.front!]) : null;
    /** Where the phone stands over the computer, on a computer laid out at this size. */
    const gapIn = (at: Rect, taken = false) => {
      const c = both ? after : before,
        { a, b } = pairRects([c.behind!, c.front!]),
        k = at.w / a.w;
      return holeIn(
        at,
        { x: (b.x - a.x) * k, y: (b.y - a.y) * k, w: b.w * k, h: b.h * k, r: b.r * k },
        c.front!.bezel * b.w * k + 2,
        taken,
      );
    };
    (both ? [after.behind!, after.front!] : [next!]).forEach((d, i) => {
      const on = both ? (i ? 'b' : 'a') : to.b && after.front ? 'b' : 'a',
        hole = both && !i,
        was = old.find((o) => o.on === on),
        same = !!was && was.html === filled.get(list[i]) && was.seen > 0.9;
      layers.push({
        el: list[i],
        d,
        on,
        at: ends ? (i ? ends.b : ends.a) : to[on]!.rect,
        seen: same || (!was && on === 'b') ? () => 1 : (t) => ramp(t, 0.3, 0.66),
      });
      if (same) list[i].classList.toggle('inked', was.inked);
      // The same things on the same screen need no ghost, unless a phone comes over them or leaves them: then it carries what the phone covers.
      const crossed = same && hole !== was.hole;
      style(list[i], { 'clip-path': hole || crossed ? gapIn(layers.at(-1)!.at) : 'none' });
      if (crossed) was.covered = hole ? 'coming' : 'going';
      else if (same) was.node = null;
    });
    old.forEach((o, i) => {
      const el = ghosts[i];
      if (!o.node) return;
      o.node.style.opacity = '';
      el.append(o.node);
      el.classList.toggle('inked', o.inked);
      style(el, { 'clip-path': o.covered ? gapIn(o.at, true) : o.clip || 'none' });
      layers.push({
        el,
        d: o.d,
        on: o.on,
        at: o.at,
        seen:
          o.covered === 'going'
            ? (t) => ramp(t, 0.35, 0.65)
            : o.on === 'b' && !both && after.behind
              ? () => 1
              : (t) => o.seen * (1 - ramp(t, 0, to.b && o.on === 'a' && !o.covered ? 0.12 : 0.2)),
      });
    });
    for (const s of [...list, ...ghosts]) {
      s.hidden = !layers.some((q) => q.el === s);
      s.classList.remove('chosen', 'odd');
    }
    for (const { el, at } of layers) {
      laid.set(el, at);
      style(el, {
        left: `${at.x}px`,
        top: `${at.y}px`,
        width: `${at.w}px`,
        height: `${at.h}px`,
        '--r': `${at.r}px`,
        '--l': `${at.l ?? at.r}px`,
      });
    }
    const room = $('#screens');
    room.classList.add('shifting');
    body.classList.add('settled');
    body.classList.remove('full');

    /* The stage draws from the same moment as the frames and the furniture. */
    const doc = () => store.current;
    const cutLook = (b: Body, aspect: number): Look => {
      const w = (b.cut.h * aspect) / canvas();
      return {
        ...lookOf(doc(), canvas()),
        quiet: b.quiet,
        cut: { x: b.cut.x - w / 2, y: b.cut.y - b.cut.h / 2, w, h: b.cut.h },
      };
    };
    const panelOf = (b: Body, d: Device): Panel => {
      const aspect = b.rect.w / b.rect.h;
      return {
        rect: b.rect,
        look: apart(d) ? { ...lookOf(doc(), aspect, slotOfDevice(d)), quiet: b.quiet } : cutLook(b, aspect),
        zone: zoneOf(d),
      };
    };
    const lead = after.behind ?? (from.b ? before.behind : undefined) ?? next!,
      ahead = after.front ?? before.front ?? next!;
    const mine = {
      now: from,
      t: 0,
      draw() {
        const { a, b, lit } = mine.now;
        for (const { el, d, on, at, seen } of layers) {
          const r = (on === 'b' ? b : a)!.rect,
            sx = r.w / at.w,
            sy = r.h / at.h;
          style(el, { transform: carry(r, at) });
          upright(el, d, sx, sy, Math.abs(sx / sy - 1) > 0.001);
          if (el.firstElementChild) style(el.firstElementChild as HTMLElement, { opacity: seen(mine.t).toFixed(3) });
        }
        const plain = mixHex('#08080a', tone.ink, 0.34);
        rim.draw(
          [a, b].flatMap((q, i): Edge[] =>
            q
              ? [
                  {
                    rect: q.rect,
                    bezel: q.skin.bezel,
                    rim: q.skin.rim,
                    metal: mixHex(plain, '#222226', q.skin.dark),
                    spine: q.skin.spine,
                    alpha: i ? 1 : lit,
                  },
                ]
              : [],
          ),
        );
      },
      end() {
        gsap.killTweensOf(mine);
        shifting = stage.scene = null;
        for (const el of ghosts) {
          el.replaceChildren();
          el.hidden = true;
        }
        for (const el of list) if (el.firstElementChild) style(el.firstElementChild as HTMLElement, { opacity: '' });
        room.classList.remove('shifting');
      },
    };
    shifting = mine;
    stage.scene = (): Scene => {
      const { part: p, a, b, lit, bare } = mine.now;
      if (broad) {
        const H = win.h,
          z = zoneOf(lead);
        return {
          a: {
            rect: { x: 0, y: 0, w: win.w, h: H, r: 0 },
            look: {
              ...lookOf(doc(), canvas()),
              quiet: a.quiet,
              cut: { x: p.x - p.h / 2, y: p.y - p.h / 2, w: p.h, h: p.h },
            },
            zone: [(a.rect.y + z[0] * a.rect.h) / H, (z[1] * a.rect.h) / H, 0],
          },
          b: b ? { ...panelOf(b, ahead), fade: 1 } : undefined,
          focus: a.rect,
          dim: 1,
          lit,
          fadeA: 1,
          bare,
          gap: bare,
        };
      }
      return {
        a: panelOf(a, melts ? single! : lead),
        b: b
          ? { ...panelOf(b, ahead), fade: 1 }
          : melts
            ? { ...panelOf(a, next!), fade: ramp(mine.t, 0.06, 0.5) }
            : undefined,
        dim: 0,
        lit: 1,
        fadeA: lit,
        bare: 0,
        gap: 1,
      };
    };
    mine.draw();
    stage.poke();
    judgeSoon(0);
    gsap.to(mine, {
      t: 1,
      duration: SHIFT,
      ease: 'none',
      onUpdate: () => {
        mine.now = momentBetween(from, to, settle(mine.t));
        mine.draw();
        stage.poke();
      },
      onComplete: landShift,
    });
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
  const painted = (data: Uint8Array, w: number, h: number) => {
    const e = document.createElement('canvas');
    e.width = w;
    e.height = h;
    e.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data as Uint8Array<ArrayBuffer>), w, h), 0, 0);
    return e;
  };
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
    // Past its edges as well, at half the pixels of the page.
    const sw = Math.round(l.w / 2),
      sh = Math.round(l.h / 2),
      m = Math.round(sh * BLEED),
      bw = sw + m * 2,
      bh = sh + m * 2;
    const more = await engine.readRegion(look, stage.phase, { w: sw, h: sh }, { x: -m, y: -m, w: bw, h: bh }, 1, z);
    return {
      rect: { x: l.x, y: l.y, w: l.w, h: l.h, r: l.r, l: l.l },
      bezel: d.bezel * side,
      rim: (d.rim ?? 0) * side,
      picture: painted(data, w, h),
      wide: painted(more, bw, bh),
      html: overlayHTML(d, app.view),
      inked: reading(seen, clockOf(d, app.view)).ink === 'Black',
    };
  }
  async function pose() {
    landShift();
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
    build();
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

  const filled = new WeakMap<HTMLElement, string>();
  /** Put things on a screen, unless they are there already. `turn` when it is the same device showing its other screen. */
  function fill(el: HTMLElement, html: string, turn = false) {
    const before = filled.get(el);
    if (before === html) return;
    filled.set(el, html);
    if (turn && before && !stage.reduced) unlock(el, html, before);
    else el.innerHTML = html;
  }
  function screens(turn = false) {
    const list = document.querySelectorAll<HTMLElement>('.screen:not(.ghost)');
    const [desk, phone] = pairOf(),
      d = app.device;
    body.classList.toggle('duo', d.kind === 'duo');
    const see = (x: Device, v: Overlay): Overlay => (x.views.some((q) => q.id === v) ? v : x.views[0].id);
    if (pairOn()) {
      fill(list[0], overlayHTML(desk, see(desk, app.view)));
      fill(list[1], overlayHTML(phone, app.view), turn);
      stage.zones.wide = zoneOf(desk);
      stage.zones.tall = zoneOf(phone);
    } else {
      fill(list[0], framing() ? overlayHTML(d, see(d, app.view)) : '', turn);
      fill(list[1], '');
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
  /** What a wallpaper has to stay readable behind. */
  const under = (d: Device) =>
    shapeOfDevice(d) === 'tall' || d.kind === 'duo' ? 'clock' : d.kind === 'wide' ? 'taskbar' : 'menu bar';
  const clockless = (d: Device) => under(d) === 'clock' && app.view === 'home';
  /** The piece that lies behind the title just now. */
  let behind = indexOf(store.current.art);
  async function judge() {
    // On the artwork the lettering is always white over the same black shade, so there is nothing to judge. Beside a device it stands on the room.
    body.classList.toggle('light', framing() && !onCanvas() && !tone.dark);
    body.classList.toggle('bare', framing() && !(onCanvas() && small()));
    if (!framing()) return;
    if (stage.hold || stage.turning) return judgeSoon();
    const doc = store.current;
    const list = document.querySelectorAll<HTMLElement>('.screen:not(.ghost)');
    const shown = pairOn() ? pairOf() : [app.device];
    for (const [i, d] of shown.entries()) {
      const z = stage.zones[shapeOfDevice(d)];
      const px = await engine.sample(lookFor(doc, aspectOf(d), canvas()), stage.phase, d.w, d.h, z);
      const r = reading(px, clockOf(d, d.views.some((v) => v.id === app.view) ? app.view : 'home'));
      list[i].classList.toggle('inked', r.ink === 'Black');
      if (d === subject() && sheet.querySelector('#calm')) {
        const what = under(d),
          calm = doc.framing[slotOfDevice(d)].quiet > 0;
        // Speak only when there is something to do: under 3 to 1, the least for lettering this large. The Home Screen has no large clock to judge.
        write($('#reading'), !calm && !clockless(d) && r.best < 3 ? `Hard to read the ${what} on this part.` : '');
        attr($('#calm'), 'aria-pressed', String(calm));
      }
    }
  }

  /* ---------- What the ring measures ---------- */

  let lastTick = 0,
    /** Radians the ring turns for a second of the loop, and for one artwork. */
    perSecond = 0.115,
    gear = 0.3;
  const scales = ARTS.map(({ id, loop: L }): Scale => ({
    id,
    name: 'Moment in the loop',
    get pitch() {
      return perSecond;
    },
    min: 0,
    max: L,
    loop: true,
    major: 1,
    minor: 0.1,
    label: (v) => `${wrap(Math.round(v), L)} s`,
    value: () => stage.phase * L,
    text: () => `${(wrap(stage.phase, 1) * L).toFixed(1)} of ${L} seconds`,
    // While the artwork plays the ring runs with it. A hand on it stops both.
    begin: () => holdStill(),
    input: (v) => {
      stage.phase = v / L;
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
      stage.phase = Math.round(v * 10) / 10 / L;
      sound.tick();
      stage.poke();
      afterScrub();
    },
    step: (d) => {
      holdStill();
      stage.phase += (d * 0.05) / L;
      sound.tick();
      stage.poke();
      afterScrub();
    },
  }));
  const scaleOf = (i: number) => scales[i];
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
  /** How large the picture is on the screen being previewed. The slider moves by ratio, so each step looks alike. */
  const ZOOM = { id: 'zoom', label: 'Zoom', min: Math.log(0.4), max: Math.log(3.2), value: 0, ends: undefined };
  /** The height a screen is cut at when nobody has resized it. */
  const plain = (d: Device) =>
    shapeOfDevice(d) === 'wide' && d.kind !== 'duo'
      ? startCrop(aspectOf(d), canvas()).s
      : (PORTRAIT[store.current.art]?.[2] ?? 1);
  const hereNow = () => ({ shape: shapeOf(canvas()), device: subject() });
  const readZoom = () => (cuts(subject()) ? plain(subject()) / cropFor(subject()).s : framingOf(hereNow()).zoom);
  function writeZoom(z: number) {
    if (cuts(subject())) nudge(subject(), 0, 0, readZoom() / z);
    else {
      framingOf(hereNow()).zoom = clamp(z, 0.4, 3.2);
      store.touch();
    }
  }
  const paramOf = (id: string) => [...store.def.params, ...common, ZOOM].find((p) => p.id === id)!;
  const readParam = (id: string) =>
    id === 'zoom'
      ? clamp(Math.log(readZoom()), ZOOM.min, ZOOM.max)
      : id === 'motion'
        ? store.current.motion
        : id === 'grain'
          ? store.current.grain
          : store.current.params[id];
  const writeParam = (id: string, v: number) => {
    const p = paramOf(id) as ArtDef['params'][number];
    v = clamp(p.step ? Math.round(v / p.step) * p.step : v, p.min, p.max);
    if (id === 'zoom') {
      writeZoom(Math.exp(v));
      return;
    }
    if (id === 'motion') store.current.motion = v;
    else if (id === 'grain') store.current.grain = v;
    else store.current.params[id] = v;
    store.touch();
  };
  /** What a slider stands at before anyone touches it. */
  const start = (id: string): number => {
    const d = docFrom(store.def);
    return id === 'zoom' ? 0 : id === 'motion' ? d.motion : id === 'grain' ? d.grain : d.params[id];
  };
  const moved = (id: string) => {
    const p = paramOf(id);
    return Math.abs(readParam(id) - start(id)) > (p.max - p.min) / 250;
  };
  function putBack(id: string) {
    land();
    writeParam(id, start(id));
    store.commit();
    sound.detent();
    landed();
  }
  const show = (id: string, v = readParam(id)) => {
    const p = paramOf(id) as ArtDef['params'][number];
    if (id === 'zoom') return `${Math.round(Math.exp(v) * 100)}%`;
    if (/light|angle/.test(id)) return `${Math.round((v * 180) / Math.PI)}°`;
    if (p.step) return String(Math.round(v));
    if (id === 'open') return `${Math.round(((v - p.min) / (p.max - p.min)) * 100)}%`;
    return String(Math.round(((v - p.min) / (p.max - p.min)) * 100));
  };
  function setDial() {
    const half = Math.acos(clamp(1 - hump() / stage.layout.R, -1, 1));
    gear = small()
      ? Math.min(half * 0.82, Math.asin(Math.min(0.9, (win.w * 0.36) / (stage.layout.R - 37))))
      : Math.min(half * 0.62, 0.3);
    perSecond = small() ? 0.2 : 0.115;
    dial.set(scaleOf(indexOf(store.current.art)));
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
  /** The journey itself, for the picture. */
  let trip: { from: Doc; to: Doc; k: number; inward: boolean; spot?: { x: number; y: number } } | null = null;
  let arrive: (() => void)[] = [];
  /** Wait for the change still travelling, and hurry it, so taps in quick succession flow into each other instead of cutting. */
  async function arrival() {
    // It changes when the journey lands.
    // oxlint-disable-next-line no-unmodified-loop-condition
    while (pending) {
      blending?.timeScale(3.5);
      await new Promise<void>((r) => arrive.push(r));
    }
  }
  /** The document as it will be once the current change has landed. */
  const aim = () => pending ?? store.current;
  /** Land the change that is still travelling, so the next edit, undo or save starts from the real thing. */
  function land() {
    if (!pending) return;
    blending?.kill();
    const to = pending;
    pending = trip = null;
    store.set(to);
    store.commit();
    const waiting = arrive;
    arrive = [];
    waiting.forEach((go) => go());
  }
  /** A look part of the way from one to another. What goes in whole steps is taken from `steps`. */
  function between(from: Doc, to: Doc, k: number, steps = k < 0.5 ? from : to): Doc {
    if (k <= 0) return from;
    if (k >= 1) return to;
    const n = copyDoc(to);
    const mid = (a: number, b: number) => a + (b - a) * k;
    n.seed = steps.seed;
    for (const p of store.def.params) {
      const a = from.params[p.id],
        b = to.params[p.id];
      // An angle goes the short way round.
      n.params[p.id] = p.step
        ? steps.params[p.id]
        : p.id === 'light' && p.min < -3
          ? wrap(mid(a, a + wrap(b - a + Math.PI, 2 * Math.PI) - Math.PI) + Math.PI, 2 * Math.PI) - Math.PI
          : mid(a, b);
    }
    n.motion = mid(from.motion, to.motion);
    for (const s of SLOTS) {
      const f = from.framing[s],
        g = n.framing[s];
      for (const id of ['x', 'y', 'zoom', 'turn', 'quiet'] as const) g[id] = mid(f[id], g[id]);
      const c = from.crop[s],
        d = n.crop[s];
      if (c && d && c.a === d.a) for (const id of ['x', 'y', 's'] as const) d[id] = mid(c[id], d[id]);
    }
    n.grain = from.grain + (to.grain - from.grain) * k;
    n.palette = to.palette.map((c, i) => mixHex(from.palette[i], c, k)) as Palette;
    return n;
  }
  function blend(to: Doc, seconds = 0.6, by?: string) {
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
    travel(from, to, seconds, false, by);
  }
  /** A button `by` which a whole new picture came opens it out of itself, and an undo closes it back in. */
  function travel(from: Doc, to: Doc, seconds: number, inward: boolean, by?: string) {
    landShift();
    pending = to;
    const t = (trip = { from, to, k: 0, inward, spot: by && recast(from, to) ? spotOf(by) : undefined });
    // Undoing a move puts the picture back in its place on the screen as well.
    const placed = JSON.stringify([from.crop, from.framing]) !== JSON.stringify([to.crop, to.framing]);
    let toned = false;
    blending = gsap.to(t, {
      k: 1,
      duration: seconds,
      // A circle has to be out from behind its button at once.
      ease: t.spot ? (x: number) => 0.55 * x * (2 - x) + 0.45 * x * x * (3 - 2 * x) : 'sine.inOut',
      onUpdate: () => {
        store.set(copyDoc(between(from, to, t.k)));
        if (placed) {
          Object.assign(part, partFor());
          place();
        }
        if (!toned && t.k > 0.5) {
          toned = true;
          paintRoom(to);
        }
      },
      onComplete: () => {
        land();
        landed();
      },
    });
  }
  /** The middle of a button, or of the dial's own button where that one is not shown. */
  function spotOf(id: string) {
    const el = $(id),
      r = (getComputedStyle(el).visibility === 'hidden' ? $('#shutter') : el).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
  function landed() {
    paintRoom();
    drawThumbs();
    if (framing()) place();
    sync();
    judgeSoon();
  }

  const panel = $('#panel'),
    sheet = $('#sheet');
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const row = (id: string) => {
    const p = paramOf(id);
    const ends = 'ends' in p && p.ends ? `, from ${p.ends[0]} to ${p.ends[1]}` : '';
    const at = ((start(id) - p.min) / (p.max - p.min)) * 100;
    return `<label class="row" data-param="${id}" title="Double-click to go back to the mark"><u style="left:${at.toFixed(2)}%"></u><span>${p.label}</span><output></output><input type="range" min="${p.min}" max="${p.max}" step="${('step' in p ? p.step : undefined) ?? (p.max - p.min) / 400}" aria-label="${p.label}${ends}" /></label>`;
  };
  const seg = (name: string, items: [string, string][], current: string) =>
    `<div class="seg" role="group" aria-label="${name}">${items.map(([v, l]) => `<button type="button" data-${name.toLowerCase().replace(/\W/g, '')}="${v}" aria-pressed="${v === current}">${l}</button>`).join('')}</div>`;

  const icons = {
    close: 'M6 6l12 12M18 6L6 18',
  };
  const tool = (id: keyof typeof icons, label: string) =>
    `<button type="button" class="tool" data-do="${id}" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg></button>`;
  const headOf = (name: string, tools: string) =>
    `<div class="head"><h3 id="work" aria-level="2" tabindex="-1">${name}</h3>${tools}${tool('close', 'Close')}</div>`;

  /** Whether the last thing done was done with a key. Focus is only moved for people who are using it. */
  let keyed = false;
  addEventListener('keydown', (e) => (keyed = !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || keyed), true);
  addEventListener('pointerdown', () => (keyed = false), true);
  /** Give focus to something that may still be on its way in. */
  function focusOn(find: () => HTMLElement | null | undefined, tries = 12) {
    const el = find();
    el?.focus({ preventScroll: !win.scrolls });
    if ((!el || document.activeElement !== el) && tries && keyed) setTimeout(() => focusOn(find, tries - 1), 60);
  }
  /** Where focus stands in the panel, in words that still mean the same once the panel has been written again. */
  function footing() {
    const el = document.activeElement as HTMLElement | null;
    if (!keyed || !el || !sheet.contains(el)) return null;
    if (el.id) return `#${el.id}`;
    const row = el.closest<HTMLElement>('[data-param]');
    if (row) return `[data-param="${row.dataset.param}"] input`;
    const tag = [...el.attributes].find((a) => a.name.startsWith('data-'));
    return tag ? `[${tag.name}="${CSS.escape(tag.value)}"]` : el.matches('.more summary') ? '.more summary' : '#work';
  }
  /** Which button of each row of choices is down, by the name of the row. */
  const chosen = () =>
    new Map(
      [...sheet.querySelectorAll('.seg')].map((row) => [
        row.getAttribute('aria-label'),
        [...row.children].findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
      ]),
    );
  function build() {
    const at = footing(),
      were = chosen();
    rebuild();
    // The line under a choice slides over from the last one. The buttons of a row are equally wide.
    if (!stage.reduced)
      for (const [name, i] of chosen()) {
        const was = were.get(name) ?? -1;
        if (was < 0 || i < 0 || was === i) continue;
        const row = [...sheet.querySelectorAll('.seg')].find((r) => r.getAttribute('aria-label') === name)!;
        row.children[i].animate([{ transform: `translateX(${(was - i) * 100}%)` }, { transform: 'none' }], {
          duration: 420,
          easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
          pseudoElement: '::after',
        });
      }
    if (at && !panel.hidden) ($(at, sheet) ?? $('#work', sheet))?.focus({ preventScroll: true });
  }
  function rebuild() {
    const def = store.def;
    panel.hidden = app.mode === 'explore';
    if (!app.saved || app.mode !== 'export') sheet.classList.remove('done');
    if (app.mode === 'explore') return;
    const top = $('.scroll', sheet)?.scrollTop ?? 0;
    if (app.mode === 'create') {
      const d = aim();
      sheet.innerHTML = `<button type="button" class="grip" data-do="fold" aria-label="Fold the controls away" aria-expanded="true"></button>${headOf('', '')}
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
          <section class="g-shape"><h4 aria-level="3">Shape</h4><div class="moves">${[0, 1, 2].map((i) => `<button type="button" data-move="${i}"><span class="pic"></span><i></i><b></b></button>`).join('')}</div><p class="how">Each tap goes one step further.</p></section>
          <section class="g-colour"><h4 aria-level="3">Colour</h4><div class="hues">${def.presets.map((p, i) => `<button type="button" data-hue="${i}"><span class="bar">${p.palette.map((c) => `<i style="background:${c}"></i>`).join('')}</span>${esc(p.name)}</button>`).join('')}</div></section>
          <section class="g-fine"><button type="button" class="reveal" data-do="fine" aria-expanded="${app.group === 'fine'}">Fine-tune</button><div class="fine">
            ${groupsOf(def)
              .map(
                ([name, ids], i) =>
                  `<h4 aria-level="3">${name}${i ? '' : ' <button type="button" data-do="reset" hidden>Reset all sliders</button>'}</h4>${ids.map(row).join('')}`,
              )
              .join('')}
            <h4 aria-level="3">Each colour <button type="button" data-do="hue">Shift all</button></h4>
            <div class="stops">${d.palette.map((c, i) => `<label style="background:${c}"><input type="color" value="${c}" data-stop="${i}" aria-label="${['Shadow', 'Deep', 'Middle', 'Light', 'Highlight'][i]} colour" /></label>`).join('')}</div>
            <button type="button" class="act shake" data-do="arrange"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5v5h-5M18.5 10a7 7 0 1 0 .5 4"/></svg>Shuffle the arrangement</button>
          </div></section>
        </div>`;
      drawThumbs();
    } else if (app.mode === 'export') buildExport();
    else {
      sheet.innerHTML = `${headOf('Favourites', '')}<div class="scroll">${store.favourites.length ? `<div class="moves">${store.favourites.map((f, i) => `<div class="keep"><button type="button" data-kept="${i}"><span class="pic"></span><b>${esc(f.name)}</b></button><button type="button" class="drop" data-drop="${i}" aria-label="Remove ${esc(f.name)} from favourites" title="Remove"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons.close}"/></svg></button></div>`).join('')}</div>` : '<p>Nothing kept yet. When a frame feels right, choose Keep and it will wait for you here, with its colours, shape and crop.</p>'}</div>`;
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
      write($('i', b), t.up ? '+' : '\u2212');
      thumb(smallLook(t.doc), stage.phase, $('.pic', b));
    });
  }
  const dims = () => {
    const c = app.device;
    return `<div class="dims"><input type="number" inputmode="numeric" min="64" max="16384" value="${c.w}" data-dim="w" aria-label="Width in pixels" /><span>×</span><input type="number" inputmode="numeric" min="64" max="16384" value="${c.h}" data-dim="h" aria-label="Height in pixels" /></div>`;
  };

  function sync() {
    const d = aim();
    syncQuick();
    if (app.mode === 'create') write($('#work'), `${store.def.name}, ${paletteName(d)}`);
    sheet
      .querySelectorAll<HTMLElement>('[data-hue]')
      .forEach((b, i) => attr(b, 'aria-pressed', String(samePalette(store.def.presets[i].palette, d.palette))));
    sheet.querySelectorAll<HTMLElement>('[data-param]').forEach((r) => {
      const id = r.dataset.param!,
        p = paramOf(id);
      // For a moment after the artwork changes, the panel still holds the sliders of the last one.
      if (!p) return;
      const v = readParam(id);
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
    const all = sheet.querySelector<HTMLElement>('[data-do=reset]');
    if (all) all.hidden = ![...store.def.params, ...common].some((p) => moved(p.id));
    const back = sheet.querySelector<HTMLElement>('[data-do=recentre]');
    if (back) back.hidden = !framed(subject());
    if (app.saved && app.savedFor !== savedKey()) {
      app.saved = null;
      void syncExport();
    }
  }
  /** The buttons used again and again. */
  let quickFor = '';
  const quickKey = () => `${store.current.art} ${stage.playing ? '' : stage.phase}`;
  function syncQuick() {
    quickFor = quickKey();
    const kept = store.isFavourite(heldPhase()),
      words = kept ? 'Remove from favourites' : 'Add to favourites',
      b = $('#q-keep');
    write($('span', b), kept ? 'Kept' : 'Keep');
    attr(b, 'title', `${words} (K)`);
    attr(b, 'aria-label', kept ? 'Kept, remove from favourites' : 'Keep, add to favourites');
    b.classList.toggle('on', kept);
    const off = (id: string, none: boolean) => {
      const x = $<HTMLButtonElement>(id);
      if (x.disabled === none) return;
      // A button that switches off lets go of focus, so its neighbour takes it.
      const held = none && document.activeElement === x;
      x.disabled = none;
      if (held) $(id === '#q-undo' ? '#q-redo' : '#q-undo').focus({ preventScroll: true });
    };
    const redo = !store.canRedo;
    if (!redo) off('#q-redo', redo);
    off('#q-undo', !store.canUndo && !(pending && !trip?.inward));
    if (redo) off('#q-redo', redo);
    const n = store.favourites.length,
      count = $('#q-kept b');
    if (count.hidden !== !n) count.hidden = !n;
    write(count, String(n));
    attr($('#q-kept'), 'aria-label', n ? `Favourites ${n}` : 'Favourites');
    attr($('#q-kept'), 'aria-pressed', String(app.mode === 'kept'));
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
  const savedKey = () => encodeDoc(store.current, wrap(stage.phase, 1));
  const heldPhase = () => (stage.playing ? undefined : wrap(stage.phase, 1));

  /**
   * Dragging a slider. The whole row is the handle and its line ends under the pointer. The browser's own thumb would be laid out on
   * every step, so the input is only told where it ended up; it still answers the keyboard and screen readers.
   */
  let pulled: HTMLElement | null = null;
  /** The last press on a slider. A second one in the same place puts it back to where it started. */
  let tapped: { id: string; at: number; x: number } | null = null;
  sheet.addEventListener('pointerdown', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('[data-param]');
    if (!r || e.button || pulled) return;
    const again =
      !!tapped && tapped.id === r.dataset.param && e.timeStamp - tapped.at < 340 && Math.abs(e.clientX - tapped.x) < 24;
    tapped = again ? null : { id: r.dataset.param!, at: e.timeStamp, x: e.clientX };
    if (again) {
      putBack(r.dataset.param!);
      return;
    }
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

  sheet.addEventListener('keydown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-param]')?.dataset.param;
    if (!id || (e.key !== 'Backspace' && e.key !== 'Delete')) return;
    e.preventDefault();
    putBack(id);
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
      if (!stage.reduced)
        $('.pic', b).animate(stage.reduced ? [] : [{ scale: 0.93 }, { scale: 1.05 }, { scale: 1 }], {
          duration: 420,
          easing: 'ease-out',
        });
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
    } else if (d.do === 'arrange') {
      land();
      store.current.seed = 1 + ((store.current.seed + Math.floor(Math.random() * 996)) % 998);
      store.touch();
      store.commit();
      sound.roll();
      landed();
    } else if (d.fold) {
      again();
      if (d.fold !== app.device.id) void pose();
    } else if (d.side) {
      again();
      pick(+d.side as 0 | 1);
    } else if (d.view) {
      app.saved = null;
      app.view = d.view as Overlay;
      screens(true);
      place();
      build();
      judgeSoon(0);
    } else if (d.do === 'fold') {
      folded(!panel.classList.contains('folded'));
    } else if (d.do === 'close') leave();
    else if (d.do === 'recentre') void recentre();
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
    } else if (d.shift) {
      const [x, y] = d.shift.split(',').map(Number);
      land();
      nudge(subject(), x * 0.02, y * 0.02);
      settleWheel();
    } else if (d.do === 'calm') {
      const f = store.current.framing[slotOfDevice(subject())];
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

  /** Which of two screens the controls act on. */
  function pick(side: 0 | 1) {
    if (!pairOn() || app.side === side || job) return;
    app.side = side;
    sound.tick();
    build();
    place();
  }

  /** On a small screen the Customise sheet is pulled down by its handle to see the picture, and up again. A press on the handle does the same. */
  function folded(on: boolean) {
    panel.classList.toggle('folded', on);
    sheet.querySelector('.grip')?.setAttribute('aria-expanded', String(!on));
  }
  let hauled = false;
  sheet.addEventListener('pointerdown', (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>('.grip');
    if (!grip || e.button) return;
    hauled = false;
    const was = panel.classList.contains('folded'),
      depth = win.h * 0.46 - 102,
      row = $('#quick');
    let by = 0;
    const drag = (n: PointerEvent) => {
      by = n.clientY - e.clientY;
      if (!hauled && Math.abs(by) < 5) return;
      hauled = true;
      if (was) panel.classList.remove('folded');
      const y = clamp((was ? depth : 0) + by, 0, depth);
      for (const el of [panel, row]) el.style.transition = 'none';
      panel.style.translate = `0 ${y}px`;
      row.style.transform = `translateY(${y}px)`;
    };
    const drop = () => {
      grip.removeEventListener('pointermove', drag);
      for (const el of [panel, row]) el.style.transition = '';
      panel.style.translate = row.style.transform = '';
      if (hauled) folded(was ? by > -40 : by > 40);
    };
    grip.setPointerCapture(e.pointerId);
    grip.addEventListener('pointermove', drag);
    grip.addEventListener('pointerup', drop, { once: true });
    grip.addEventListener('pointercancel', drop, { once: true });
  });
  // The click that ends a pull is not a press.
  sheet.addEventListener(
    'click',
    (e) => {
      if (hauled && (e.target as HTMLElement).closest('.grip')) e.stopImmediatePropagation();
      hauled = false;
    },
    true,
  );

  /** Put the picture back where this artwork starts on this screen. */
  async function recentre() {
    const d = subject();
    if (job) return;
    // A cut is a window on the picture. Moving it back leaves the picture as it was made.
    if (!cuts(d)) Object.assign(framingOf(hereNow()), { x: 0, y: 0, zoom: 1, turn: 0 });
    delete store.current.crop[slotOfDevice(d)];
    await firstCrop(d);
    store.touch();
    store.commit();
    sound.tick();
    relayout();
    judgeSoon(0);
  }
  /** Any choice made after a save takes its message away and brings the framing back. */
  function again() {
    if (!app.saved) return;
    app.saved = null;
    void syncExport();
  }
  async function aimAt(d: Device) {
    if (d === app.device && !app.pair) return;
    app.device = d;
    app.pair = false;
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
    const duo = d.kind === 'duo',
      both = pairOn();
    sheet.innerHTML = `${headOf('Save wallpaper', '')}<div class="scroll">
      ${seg(
        'For',
        [
          ['phone', 'Phone'],
          ['duo', 'Foldable'],
          ['desktop', 'Desktop'],
          ['both', 'Both'],
        ],
        duo ? 'duo' : both ? 'both' : isPhone(d) ? 'phone' : d.kind === 'desktop' || d.kind === 'wide' ? 'desktop' : '',
      )}
      ${
        both
          ? seg(
              'Side',
              [
                ['1', 'Adjust phone'],
                ['0', 'Adjust desktop'],
              ],
              String(app.side),
            )
          : ''
      }
      ${
        (both ? app.side : tall || duo)
          ? seg(
              'View',
              [
                ['lock', 'Lock Screen'],
                ['home', 'Home Screen'],
              ],
              app.view,
            )
          : ''
      }
      ${
        duo
          ? seg(
              'Fold',
              [
                ['duo', 'Closed'],
                ['duo-open', 'Open'],
              ],
              d.id,
            )
          : ''
      }
      <div class="framing">
      <h4 aria-level="3">Drag the picture to place it <button type="button" data-do="recentre" aria-label="Reset the position and zoom" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v5h5M5.5 10a7.5 7.5 0 1 1-1 5"/></svg>Reset</button></h4>
      ${row('zoom')}
      <button type="button" class="switch" id="calm" data-do="calm" aria-pressed="false"${clockless(subject()) ? ' hidden' : ''}><span>Darken behind the ${under(subject())}</span><i></i></button>
      <p id="reading"></p>
      </div>
      <div class="part"></div>
      ${seg('Kind', [['still', 'Still'], ['loop', 'Loop'], ...(tall || app.pair ? [['live', 'Live Photo'] as [string, string]] : [])], app.kind)}
      <div class="note before"></div>
      <ul class="takes" aria-label="What will be saved"></ul>
      <details class="more"${more ? ' open' : ''}><summary>More sizes and formats</summary>
        ${
          cuts(subject())
            ? `<h4 aria-level="3">Position</h4><div class="seg" role="group" aria-label="Move the picture">${(
                [
                  ['1,0', 'left', 'M20 12H4M11 5l-7 7 7 7'],
                  ['0,1', 'up', 'M12 20V4M5 11l7-7 7 7'],
                  ['0,-1', 'down', 'M12 4v16M5 13l7 7 7-7'],
                  ['-1,0', 'right', 'M4 12h16M13 5l7 7-7 7'],
                ] as const
              )
                .map(
                  ([v, l, a]) =>
                    `<button type="button" data-shift="${v}" aria-label="Move ${l}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${a}"/></svg></button>`,
                )
                .join('')}</div>`
            : ''
        }
        ${app.pair ? '' : `<h4 aria-level="3">Screen</h4><ul class="list">${list}</ul>${d.id === 'custom' ? `<h4 aria-level="3">Size</h4>${dims()}` : `<h4 aria-level="3">Size</h4><ul class="list">${d.sizes.map((s) => `<li><button type="button" data-size="${s.w}x${s.h}" aria-pressed="${s.w === d.w && s.h === d.h}"><span>${s.name}</span><span>${s.w} × ${s.h}</span></button></li>`).join('')}</ul>`}`}
        ${
          app.kind === 'still'
            ? `<h4 aria-level="3">Format</h4>${seg(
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
            ? `<h4 aria-level="3">Length</h4>${seg(
                'Seconds',
                [
                  ['5', '5 s'],
                  ['10', '10 s'],
                  ['15', '15 s'],
                  ['30', '30 s'],
                ],
                String(app.seconds),
              )}
          <h4 aria-level="3">Frames per second</h4>${seg(
            'Fps',
            [
              ['30', '30'],
              ['60', '60'],
            ],
            String(app.fps),
          )}
          <h4 aria-level="3">Detail</h4>${seg(
            'Clip',
            [
              ['720', '720p'],
              ['1080', '1080p'],
              ['2160', '4K'],
            ],
            String(app.clipScale),
          )}
          <h4 aria-level="3">Format</h4>${seg(
            'Container',
            [
              ['mp4', 'MP4'],
              ['webm', 'WebM'],
            ],
            app.container,
          )}`
            : ''
        }
      </details></div>
      <div class="foot"><div class="note after" role="status"></div><button type="button" class="go" data-do="export"><i></i><b></b></button></div>`;
    judgeSoon(0);
    $<HTMLDetailsElement>('.more', sheet).addEventListener('toggle', (e) => {
      more = (e.target as HTMLDetailsElement).open;
    });
    void syncExport();
  }
  /** What to know about a kind of file: a few words, and the rest for whoever asks. */
  const tip = (badge: string, more: string) =>
    `<details class="tip"><summary><b>${badge}</b><span>How it works</span></summary>${more}</details>`;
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
    // A clip holds whole loops, so its length sets how fast the artwork moves in it.
    const pace = (Math.max(1, Math.round(app.seconds / store.def.loop)) * store.def.loop) / app.seconds;
    const form =
      kind === 'still'
        ? { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WebP' }[app.still]
        : kind === 'loop'
          ? `${app.container.toUpperCase()}, ${app.seconds} s${Math.abs(pace - 1) > 0.05 ? `, ${pace.toFixed(1)}×` : ''}`
          : 'Zip';
    const of = app.pair ? pairOf().reverse() : [app.device];
    $('.takes', sheet).innerHTML = (kind === 'live' ? t.slice(0, 1) : t)
      .map((x, i) => {
        const n = of[i],
          c = kind === 'loop' ? clipSize(x) : x;
        // A clip is not for an iPhone, so it is named by the shape of the screen alone.
        const name =
          kind === 'loop' && (n.kind === 'iphone' || n.kind === 'duo')
            ? n.kind === 'iphone'
              ? 'Phone'
              : `Foldable, ${n.id === 'duo' ? 'closed' : 'open'}`
            : n.id === 'custom' || n.name === sizeName(n)
              ? n.name
              : /iPhone/.test(sizeName(n))
                ? sizeName(n)
                : `${n.name}, ${sizeName(n)}`;
        return `<li><span>${name}</span><span>${c.w} × ${c.h}, ${form}</span></li>`;
      })
      .join('');
    before.innerHTML = '';
    after.innerHTML = app.saved ?? '';
    sheet.classList.toggle('done', !!app.saved);
    if (kind === 'still') {
      label.textContent = app.pair ? 'Save both wallpapers' : 'Save wallpaper';
      const ok = t.every((x) => exporter!.canHold(x.w, x.h));
      go.disabled = !ok;
      if (!ok)
        before.innerHTML =
          '<p>This browser cannot hold an image that large. Choose a smaller size, or open Shaderframe on a desktop computer.</p>';
    } else if (kind === 'loop') {
      const c = clipSize(s);
      label.textContent = app.pair ? 'Save both loops' : 'Save loop';
      for (const k of ['mp4', 'webm'] as Container[]) {
        const can = await exporter.codecFor(k, c.w, c.h, app.fps);
        const b = sheet.querySelector<HTMLButtonElement>(`[data-container="${k}"]`);
        if (b) b.disabled = !can;
        if (k === app.container) {
          go.disabled = !can;
          before.innerHTML = can
            ? tip(
                'Android & desktop',
                `<p>A looping ${k.toUpperCase()} for wallpaper apps on Android and computers. iPhone does not take video as wallpaper: use Live Photo there.</p>${Math.abs(pace - 1) > 0.05 ? `<p>At this length ${store.def.name} moves ${pace.toFixed(1)} times its usual speed.</p>` : ''}`,
              )
            : `<p>This browser cannot make ${k === 'mp4' ? 'an MP4' : 'a WebM'} at this size. Try ${k === 'mp4' ? 'WebM' : 'MP4'} or a smaller size.</p>`;
        }
      }
    } else {
      const codec = await exporter.codecFor('mov', 1080, 1920, 30);
      go.disabled = !codec;
      label.textContent = 'Save Live Photo';
      before.innerHTML = !codec
        ? '<p>This browser cannot make the movie half of a Live Photo. Safari and Chrome on a recent Mac can.</p>'
        : tip(
            'Needs a Mac',
            `<p>A website cannot put a Live Photo on an iPhone. You get a zip with a photo and a three second movie. On a Mac, unzip it and drag both files into Photos together; iCloud or AirDrop then brings it to your iPhone.</p>
        <p>It plays in Photos. Motion on the Lock Screen is not guaranteed, because Apple does not document what it checks for.${codec === 'avc' ? ' The Lock Screen is reported to refuse the kind of movie this browser makes. Safari can make the other kind.' : ''} No Mac? Save the still.</p>`,
          );
    }
    body.dataset.busy = '';
    if (app.saved) {
      const fresh = 2400 - (performance.now() - app.savedAt);
      label.textContent = fresh > 0 ? 'Saved' : 'Save again';
      if (fresh > 0)
        setTimeout(() => {
          if (app.saved && !job) void syncExport();
        }, fresh + 20);
    }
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
    landShift();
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
        const base = `shaderframe-${doc.art}-${doc.seed}${app.pair ? `-${t.name}` : ''}`;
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
      Object.assign(window, { __lastExport: out });
      if (!kept) {
        say('Not saved.');
        return;
      }
      sound.lock();
      stage.hold = false;
      stage.salute();
      const mb = out.reduce((n, f) => n + f.blob.size, 0) / 1e6;
      const size = `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
      // Saving on the very phone it is for is a shorter road than handing the file over from a computer.
      const here = own.kind === app.device.kind && matchMedia('(pointer: coarse)').matches;
      const next =
        app.kind === 'live'
          ? 'Next: unzip it on a Mac and drag both files into Photos.'
          : app.kind === 'loop'
            ? 'Next: open it in your wallpaper app.'
            : app.device.kind === 'duo'
              ? here
                ? 'Open them from Downloads, save to Photos, then Settings, Wallpaper, Add New Wallpaper.'
                : 'Next: open on your iPhone Duo and save to Photos, then Settings, Wallpaper, Add New Wallpaper.'
              : app.pair
                ? 'Next: set each one from the settings of its own device.'
                : app.device.kind === 'iphone'
                  ? here
                    ? 'Open it from Downloads, save to Photos, then Share, Use as Wallpaper.'
                    : 'Next: open it on your iPhone, save it to Photos, then Share, Use as Wallpaper.'
                  : app.device.kind === 'android'
                    ? 'Next: open it in your gallery and choose Set as wallpaper.'
                    : 'Next: choose it in your wallpaper settings.';
      app.saved = `<p class="ok"><b>${out.length > 1 ? 'Both saved' : 'Saved'}, ${size}</b><br/>${next}</p><p><button type="button" class="link" data-do="link">Copy a link to this design</button></p>`;
      app.savedAt = performance.now();
      app.savedFor = savedKey();
    } catch (e) {
      if (e instanceof ex.Cancelled) say('Cancelled. Nothing was saved.');
      else {
        console.error(e);
        say(
          e instanceof Error && /browser/.test(e.message)
            ? e.message
            : 'Saving stopped before it finished. Try a smaller size.',
        );
      }
    } finally {
      job = null;
      stage.hold = false;
      sweep(0);
      stage.poke();
      if (app.mode === 'export') build();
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
    caption();
  }
  let moment: number | null = null;
  function go(mode: Mode) {
    if (job) {
      say('Your wallpaper is still saving. Cancel that first.');
      return;
    }
    land();
    const was = app.mode;
    if (mode === was) return;
    if (keyed && was === 'explore') opener = document.activeElement as HTMLElement | null;
    if (mode !== 'explore') {
      if (stage.playing && moment !== null) stage.phase = moment;
      holdStill();
    }
    moment = null;
    if (mode === 'export') {
      // Save is opened from somewhere, and closing it leads back there.
      app.from = was;
      app.saved = null;
      app.pair = app.device.kind === 'duo';
      app.side = 1;
    }
    if (trial) {
      gsap.killTweensOf(trial);
      trial = null;
    }
    app.mode = mode;
    body.dataset.mode = mode;
    if (mode === 'kept') $('#toast').classList.remove('show');
    body.classList.remove('settled');
    panel.classList.remove('folded');
    document
      .querySelectorAll('[data-go]')
      .forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.go === mode)));
    const seen: Promise<unknown> = framing() ? firstCrops() : Promise.resolve();
    void seen.then(() => {
      if (app.mode !== mode) return;
      paintRoom();
      build();
      relayout();
      setDial();
      lower();
      // First the crop, then the clock settles over it.
      setTimeout(() => body.classList.add('settled'), stage.reduced ? 0 : 620);
      if (!panel.hidden && !stage.reduced) {
        gsap.killTweensOf(panel);
        gsap.fromTo(panel, small() ? { y: 60, opacity: 0 } : { x: 90, opacity: 0 }, {
          x: 0,
          y: 0,
          opacity: 1,
          duration: 0.6,
          ease: 'expo.out',
          clearProps: 'transform',
        });
      }
      if (keyed) {
        if (mode !== 'explore') focusOn(() => (app.mode === mode ? $('#work', sheet) : null));
        else if (opener !== body) {
          const back =
            opener && !panel.contains(opener) ? opener : $(was === 'kept' ? '#q-kept' : `#hub [data-go=${was}]`);
          focusOn(() => (app.mode === mode ? back : null));
        }
      }
      // Judged before the clock fades in, so it never appears in the last picture's colour and then changes.
      judgeSoon(0);
    });
    sound.detent();
  }
  /** What opened the panel, to come back to when it closes. */
  let opener: HTMLElement | null = null;
  /** Close what is open and return to where it was opened from, on the same frame. */
  function leave() {
    if (job) {
      job.abort();
      return;
    }
    go(app.mode === 'export' ? app.from : 'explore');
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
    }
    title();
    landed();
    setDial();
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

  /** The line under the title, and the name or number between the two arrows in the header. */
  function caption() {
    const a = ARTS[behind];
    write($('#line'), stage.playing ? `${a.loop} s loop` : 'Turn the dial to find a frame');
    // Exploring, the name already stands large on the picture.
    write($('#now span'), app.mode === 'explore' ? `${behind + 1} of ${ARTS.length}` : a.name);
    attr(
      $('#now'),
      'aria-label',
      `${$('#now span').textContent}, ${app.mode === 'explore' ? a.name : `artwork ${behind + 1} of ${ARTS.length}`}. Show all artworks`,
    );
    if (!pieces.hidden)
      pieces.querySelectorAll('button').forEach((b, i) => attr(b, 'aria-current', String(i === behind)));
  }

  /* ---------- One artwork to another ---------- */

  const pieces = $('#pieces'),
    now = $('#now');
  pieces.innerHTML = ARTS.map(
    (a, i) =>
      `<button type="button" data-piece="${i}"><i style="--at:${PICTURES.indexOf(a.id)}"></i><span>${a.name}</span></button>`,
  ).join('');
  /** Focus goes in with the box. Opened with the mouse, no ring is drawn until a key is pressed. */
  const quietly = (box: HTMLElement, el: HTMLElement) => {
    box.classList.toggle('quiet', !keyed);
    if (!keyed) addEventListener('keydown', () => box.classList.remove('quiet'), { once: true, capture: true });
    el.focus({ preventScroll: true });
  };
  const showPieces = (on: boolean) => {
    if (pieces.hidden === !on) return;
    now.setAttribute('aria-expanded', String(on));
    if (!on) return popup(pieces, false);
    // It has to be there before it can be scrolled to the artwork on show, and only then do the rows in sight come in.
    pieces.hidden = false;
    caption();
    const at = $<HTMLElement>(`[data-piece="${behind}"]`, pieces);
    pieces.scrollTop = at.offsetTop - pieces.clientHeight / 2;
    pieces.hidden = true;
    popup(pieces, true);
    quietly(pieces, at);
  };
  const free = () => {
    if (job) say('Your wallpaper is still saving. Cancel that first.');
    return !job;
  };
  function turnBy(by: number) {
    if (!free()) return;
    land();
    if (pairOn()) stage.jump(by);
    else stage.turn(by);
  }
  // After a click the space bar should still mean Freeze and Play.
  for (const [id, by] of [
    ['#prev', -1],
    ['#next', 1],
  ] as const)
    $(id).addEventListener('click', (e) => {
      if (e.detail) (e.currentTarget as HTMLElement).blur();
      turnBy(by);
    });
  now.addEventListener('click', () => showPieces(!!pieces.hidden));
  pieces.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-piece]');
    if (!b) return;
    showPieces(false);
    if (!e.detail) now.focus({ preventScroll: true });
    if (!free()) return;
    land();
    const by = +b.dataset.piece! - wrap(Math.round(stage.target));
    if (by && pairOn()) stage.jump(by);
    else stage.goTo(+b.dataset.piece!);
  });
  pieces.addEventListener('keydown', (e) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [...pieces.querySelectorAll('button')];
    all[wrap(all.indexOf(document.activeElement as HTMLButtonElement) + by, all.length)].focus();
  });
  /** An artwork reached while a wallpaper is being framed still has to be placed on that screen, once it has come in. */
  let owed = false;
  function reframe() {
    owed = false;
    const doc = store.current;
    void firstCrops().then(() => {
      if (framing() && store.current === doc) relayout();
    });
  }

  function title(animate = true) {
    const nm = $('#name');
    document.title = `${store.def.name}, Shaderframe`;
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
    setDial();
    owed = framing();
    judgeSoon();
  };

  /** Where the title stands, seen from the dial's centre: the circle has half covered it at this radius. Known from the stylesheet, never asked for. */
  const titleAt = () => {
    const l = stage.layout,
      s = small(),
      size = s ? clamp(win.w * 0.16, 48, 84) : clamp(win.w * 0.064, 44, 104);
    return Math.hypot(
      l.cx - (s ? 18 : 26) - size * 1.5,
      l.cy - win.h + (s ? 266 : win.w > 1800 ? 131 : 239) + size * 0.45,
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
    } else {
      stage.release();
    }
    faceplate();
    caption();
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
    const scrubbing = dial.hot;
    if (body.classList.contains('scrubbing') !== scrubbing) body.classList.toggle('scrubbing', scrubbing);
    // Only while it can be seen.
    if (scrubbing) stamp(ph * L);
    if (!stage.playing && !job && sweepAt !== ph) sweep(ph);
    else if (stage.playing && sweepAt && !job) sweep(0);
    const turning = stage.turning;
    if (turning || trailing || behind !== wrap(Math.round(stage.x))) follow();
    trailing = turning;
    if (owed && !turning) reframe();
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
    mode: 'turn' | 'place' | 'crop';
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
    landShift();
    art.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    wake();
    land();
    const at = rectAt(e.clientX, e.pageY);
    pick(at.shape === 'wide' ? 0 : 1);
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
    // A drag on the picture turns to another artwork, playing or held. Time belongs to the dial.
    const mode = app.mode === 'explore' ? 'turn' : cuts(at.device) ? 'crop' : 'place';
    gesture = {
      mode,
      ...at,
      x0: stage.x,
      a0: bearing(e.clientX, e.pageY),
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
      const x = g.x0 - (bearing(e.clientX, e.pageY) - g.a0) / stage.slot;
      const dt = Math.max(1, e.timeStamp - g.t);
      g.vel = g.vel * 0.7 + ((x - stage.x) / dt) * 300;
      stage.x = x;
      g.t = e.timeStamp;
      stage.poke();
    } else if (g.mode === 'place') {
      f.x = clamp(f.x + dx * unit, -3, 3);
      f.y = clamp(f.y - dy * unit, -3, 3);
      store.touch();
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
      // Of two screens, the one tapped is the one adjusted.
      if (app.mode === 'create' || (framing() && !pairOn())) zen(true);
      else if (e.timeStamp - lastTap < 320) {
        shutter();
        lastTap = 0;
      } else lastTap = e.timeStamp;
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
      if (win.scrolls && !e.ctrlKey) return;
      e.preventDefault();
      if (app.zen || job) return;
      wake();
      land();
      const at = rectAt(e.clientX, e.pageY);
      if (app.mode === 'explore' && !e.ctrlKey) {
        if (e.timeStamp - wheelAt > 260) {
          wheelAcc = 0;
          coasting = false;
          lastPush = 0;
        }
        wheelAt = e.timeStamp;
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
    const leave = () => {
      // It waits for whoever is on its button.
      if (t.matches(':hover, :focus-within')) toastT = window.setTimeout(leave, 1500);
      else t.classList.remove('show');
    };
    toastT = window.setTimeout(leave, act ? 6000 : 3200);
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
    setDial();
    judgeSoon(400);
  }
  /** Go back or forward one step. On the same artwork the picture travels there, an undo closing in on the dial and a redo spreading from it. */
  async function step(way: 'undo' | 'redo') {
    if (job) return;
    await arrival();
    const from = copyDoc(shown(store.current));
    if (!store[way]()) return;
    const to = adopt(copyDoc(store.current));
    if (from.art !== to.art || stage.reduced) {
      afterJump(true);
      return;
    }
    if (trial) {
      gsap.killTweensOf(trial);
      trial = null;
    }
    // The history already stands at the end of the journey. Only the picture still has to get there.
    store.set(to);
    store.absorb();
    store.set(copyDoc(from));
    travel(from, to, 0.65, way === 'undo', `#q-${way}`);
    nod(`#q-${way}`, way === 'undo' ? -1 : 1);
    build();
    sync();
  }
  /** The button answers with a small turn of its icon. */
  function nod(id: string, way: number) {
    if (stage.reduced) return;
    $(`${id} svg`).animate(
      [{ transform: 'none' }, { transform: `rotate(${way * 28}deg)`, offset: 0.35 }, { transform: 'none' }],
      { duration: 460, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
    );
  }
  let rolling = false;
  const tools = {
    undo: () => void step('undo'),
    redo: () => void step('redo'),
    kept: () => (app.mode === 'kept' ? leave() : go('kept')),
    shuffle: async () => {
      if (job || rolling) return;
      rolling = true;
      let pick = randomise(aim());
      sound.roll();
      nod('#q-random', 1);
      try {
        // Roll a few, look at each, keep the first that is neither flat nor blown out.
        for (let i = 0; i < 5; i++) {
          const px = await engine.sample(lookOf(pick, canvas()), stage.phase, win.w, win.h, [0.2, 0.2, 0]);
          const s = stats(px, 0, 1, 0, 1);
          const range = Math.sqrt(s.hi) - Math.sqrt(s.lo);
          if (range > 0.16 && s.mid < 0.86) break;
          pick = randomise(aim());
        }
        await arrival();
      } finally {
        rolling = false;
      }
      // The look was rolled from the artwork on screen. If that has changed meanwhile, let it go.
      if (pick.art === store.current.art && !job) blend(pick, 0.75, '#q-random');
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
      if ((window as { claude?: { use?: unknown } }).claude?.use) {
        say('This preview cannot carry a link. Add it to your favourites instead.');
        return;
      }
      land();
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
      // In the open menu the words on the button have just changed, which says it already.
      if (menu.hidden) say(on ? 'Sound on' : 'Sound off');
    },
    hide: () => zen(true),
  };
  const menu = $('#menu'),
    menuButton = $('#more');
  const showMenu = (on: boolean) => {
    popup(menu, on);
    menuButton.setAttribute('aria-expanded', String(on));
  };
  /* The small i beside the name, as on the owner's other pieces: who made this. */
  const credits = $('#credits'),
    info = $('#info');
  const showCredits = (on: boolean) => {
    if (on) {
      // The name is written in the colours of the artwork on show, those that can be read on this ground.
      const seen = store.current.palette.filter((c) => contrast(luminance(c), luminance(tone.ground)) >= 3);
      style($('.who', credits), {
        '--name':
          seen.length > 1 ? `linear-gradient(100deg, ${seen.join(', ')})` : 'linear-gradient(var(--ink), var(--ink))',
      });
    }
    popup(credits, on);
    attr(info, 'aria-expanded', String(on));
  };
  info.addEventListener('click', () => showCredits(!!credits.hidden));
  menuButton.addEventListener('click', () => {
    showMenu(!!menu.hidden);
    if (!menu.hidden) quietly(menu, $('button', menu));
  });
  addEventListener(
    'pointerdown',
    (e) => {
      if (!menu.hidden && !(e.target as HTMLElement).closest('#menu, #more')) showMenu(false);
      if (!credits.hidden && !(e.target as HTMLElement).closest('#credits, #info')) showCredits(false);
      if (!(e.target as HTMLElement).closest('#pieces, #now')) showPieces(false);
    },
    true,
  );
  for (const id of ['link', 'sound'] as const)
    $(`#t-${id}`).addEventListener('click', () => {
      showMenu(false);
      if (keyed) menuButton.focus();
      void tools[id]();
    });

  /* The list of keys, for people at a keyboard. */
  const keys = $<HTMLDialogElement>('#keys');
  if (!/Mac|iP(hone|ad|od)/.test(navigator.platform))
    keys.querySelectorAll('[data-pc]').forEach((k) => (k.textContent = (k as HTMLElement).dataset.pc!));
  let asked: HTMLElement | null = null;
  const showKeys = () => {
    asked = menu.hidden ? (document.activeElement as HTMLElement | null) : menuButton;
    showMenu(false);
    showPieces(false);
    keys.showModal();
  };
  /** It sinks away before it closes. */
  const closeKeys = () => {
    if (!keys.open || keys.classList.contains('leaving')) return;
    if (stage.reduced) return keys.close();
    keys.classList.add('leaving');
    setTimeout(() => {
      keys.classList.remove('leaving');
      keys.close();
    }, 180);
  };
  keys.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeKeys();
  });
  $('#t-keys').addEventListener('click', showKeys);
  // The dialog fills its own box, so a press on the dialog itself is a press outside that box.
  keys.addEventListener('click', (e) => {
    if (e.target === keys || (e.target as HTMLElement).closest('.close')) closeKeys();
  });
  keys.addEventListener('close', () => {
    if (keyed && asked && asked !== body) asked.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  });
  // Keys without Ctrl or Cmd get in the way of speech control and of shaky hands, so they can be switched off.
  const SINGLE = 'wallshader.keys';
  let single = true;
  try {
    single = localStorage.getItem(SINGLE) !== 'off';
  } catch {
    /* storage unavailable */
  }
  const singleSwitch = $('#single');
  attr(singleSwitch, 'aria-pressed', String(single));
  singleSwitch.addEventListener('click', () => {
    single = !single;
    attr(singleSwitch, 'aria-pressed', String(single));
    try {
      localStorage.setItem(SINGLE, single ? 'on' : 'off');
    } catch {
      /* storage unavailable */
    }
  });
  // An open list closes when focus moves on from it.
  addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement;
    if (!menu.hidden && !el.closest('#menu, #more')) showMenu(false);
    if (!credits.hidden && !el.closest('#credits, #info')) showCredits(false);
    if (!pieces.hidden && !el.closest('#pieces, #now')) showPieces(false);
  });

  for (const [id, run] of [
    ['#q-undo', tools.undo],
    ['#q-redo', tools.redo],
    ['#q-random', tools.shuffle],
    ['#q-keep', tools.keep],
    ['#q-kept', tools.kept],
    ['#hide', tools.hide],
    ['#q-hide', tools.hide],
  ] as const)
    $(id).addEventListener('click', (e) => {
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
    // On an upright window a phone grows to fill the screen, and goes back above the sheet.
    if (framing() && canvas() < 1) relayout();
    lower();
    if (!on) wake();
  }
  /** The ring sinks when nothing needs it: hidden controls, a wallpaper being saved, or a sheet on a small screen. */
  function lower() {
    const v =
      app.zen || framing() || (small() && app.mode !== 'explore') ? 0 : body.classList.contains('idle') ? 0.62 : 1;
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
    if (keys.open) {
      if (k === '?') closeKeys();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && k === 'z') {
      e.preventDefault();
      tools[e.shiftKey ? 'redo' : 'undo']();
      return;
    }
    // The browser would save the page, which is no use to anyone here.
    if ((e.metaKey || e.ctrlKey) && k === 's' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      if (app.zen || job || e.repeat) return;
      if (framing()) $<HTMLButtonElement>('.go', sheet).click();
      else go('export');
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!single && k.length === 1 && k !== ' ') return;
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
      } else if (!credits.hidden) {
        showCredits(false);
        info.focus();
      } else if (!pieces.hidden) {
        showPieces(false);
        now.focus();
      } else if (app.mode !== 'explore') leave();
      return;
    }
    // A slider has no use for the space bar or for letters, so they keep their meaning after one has been moved.
    const slider = el.matches?.('input[type=range]');
    if (k === ' ' && (slider || !el.matches?.('button, input'))) {
      e.preventDefault();
      shutter();
      return;
    }
    if (k === '?') {
      showKeys();
      return;
    }
    if ((el.matches?.('input') && !(slider && k.length === 1)) || el.closest?.('#menu, #pieces')) return;
    // By place on the keyboard, as some layouts need Shift for a figure.
    const nth = /^Digit([1-4])$/.exec(e.code)?.[1];
    if (nth && framing()) {
      if (!job) sheet.querySelectorAll<HTMLElement>('[data-for]')[+nth - 1]?.click();
      return;
    }
    const arrow = (
      { arrowright: [1, 0], arrowleft: [-1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<
        string,
        [number, number]
      >
    )[k];
    if (arrow && e.shiftKey && framing() && cuts(subject())) {
      e.preventDefault();
      const way = -0.01;
      nudge(subject(), arrow[0] * way, arrow[1] * way);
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
    if (arrow) {
      e.preventDefault();
      turnBy(arrow[1]);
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
      s: () => (framing() ? leave() : go('export')),
      f: tools.kept,
      a: () => showPieces(true),
      // Preview used to be a screen of its own.
      p: () => (framing() ? leave() : go('export')),
    };
    if (act[k]) {
      act[k]();
      wake();
    }
  });

  /* ---------- Getting out of the way ---------- */

  /**
   * The address follows the design, so a reload or a copied address brings back the same artwork, colours and frame.
   * An untouched visit keeps a clean address. While a file is being saved it waits.
   */
  let rememberT = 0,
    written = '';
  const code = () => encodeDoc(store.current, stage.playing ? undefined : wrap(stage.phase, 1));
  function remember() {
    clearTimeout(rememberT);
    if (job) return;
    const now = code();
    if (now === written) return;
    written = now;
    try {
      history.replaceState(history.state, '', `#w=${now}`);
    } catch {
      /* a sandboxed preview keeps its own address */
    }
  }
  function rememberSoon() {
    clearTimeout(rememberT);
    rememberT = window.setTimeout(remember, 500);
  }

  let idleT = 0;
  function wake() {
    rememberSoon();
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
        !pieces.hidden ||
        keys.open ||
        document.activeElement?.matches(':focus-visible')
      )
        return;
      body.classList.add('idle');
      lower();
    }, 12_000);
  }
  addEventListener('pointermove', wake, { passive: true });
  addEventListener('keydown', wake);

  store.on(() => {
    sync();
    rememberSoon();
  });
  addEventListener('pagehide', remember);
  addEventListener('resize', () => {
    stage.resize();
    adopt(store.current);
    relayout(false);
    setDial();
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
  setDial();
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
  written = code();
  wake();
  Object.assign(window, { __wallshader: { stage, store, engine, app, go, dial, part } });
}

void boot();
