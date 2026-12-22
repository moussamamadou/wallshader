import gsap from 'gsap';
import { ARTS } from '../arts';
import { contrast, luminance, mixHex, shiftPalette, toLinear } from '../engine/color';
import { Engine, type Rect } from '../engine/engine';
import type { ArtDef, Palette } from '../engine/types';
import { DEVICES, overlayHTML, shapeOfDevice, zoneOf, type Device, type Overlay } from './devices';
import { Dial, type Scale } from './dial';
import type { Container, Progress, StillType } from './exporter';
import { Sound } from './sound';
import { Stage, toneOf, wrap, type Layout } from './stage';
import { copyDoc, decodeDoc, docFrom, encodeDoc, indexOf, lookOf, NEUTRAL, randomise, shapeOf, Store, type Doc, type Shape } from './store';

type Mode = 'explore' | 'create' | 'frame' | 'export' | 'kept';
const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const body = document.body;

const incoming = decodeDoc(new URLSearchParams(location.hash.slice(1)).get('w') ?? '');
const store = new Store(incoming?.doc ?? docFrom(ARTS[0]));
const sound = new Sound();
const art = $<HTMLCanvasElement>('#art');
const engine = new Engine(art, ARTS);

const app = {
  mode: 'explore' as Mode,
  device: DEVICES[0] as Device,
  view: 'lock' as Overlay,
  pair: false,
  param: null as string | null,
  /** What a drag on the picture moves while creating. */
  drag: 'place' as 'place' | 'shape',
  kind: 'still' as 'still' | 'loop' | 'live',
  size: { w: 1206, h: 2622, name: 'iPhone 6.3″' },
  still: 'image/png' as StillType,
  container: 'mp4' as Container,
  seconds: 10,
  fps: 30,
  clipScale: 1080,
  zen: false,
};
const small = () => innerWidth <= 820;

/* ---------- Boot ---------- */

async function boot() {
  try {
    await engine.init(new URLSearchParams(location.search).has('gl'));
  } catch (err) {
    console.error(err);
    body.classList.remove('boot');
    $('main').innerHTML = '<div class="stop"><div><h2>This browser cannot draw Wallshader</h2><p>It needs WebGPU or WebGL 2. Try a current version of Chrome, Edge, Safari or Firefox, and check that hardware acceleration is on.</p></div></div>';
    return;
  }
  // A lost graphics device cannot be revived in place. Reopen once on WebGL 2, with the artwork intact.
  (engine.renderer as any).onDeviceLost = (info: unknown) => {
    console.warn('Graphics device lost', info);
    if (sessionStorage.getItem('wallshader.lost')) return;
    try { sessionStorage.setItem('wallshader.lost', '1'); } catch { return; }
    const url = new URL(location.href);
    url.searchParams.set('gl', '');
    url.hash = `w=${encodeDoc(store.current)}`;
    location.replace(url);
  };
  const stage = new Stage(engine, store, sound, indexOf(store.current.art));
  const dial = new Dial($<HTMLCanvasElement>('#dial'), () => stage.layout, () => wake());
  if (incoming?.phase !== undefined) { stage.phase = incoming.phase; stage.stop(); }

  /* ---------- Layout ---------- */

  const hump = () => (small() ? 138 : 146);
  const sheetH = () => Math.round(innerHeight * 0.4);
  const zone = () => ({ x: 0, y: small() ? 58 : 70, w: innerWidth - (small() ? 0 : 348), h: innerHeight - hump() - (small() ? sheetH() - 10 + 58 : 70 + 26) });

  const fit = (area: { x: number; y: number; w: number; h: number }, aspect: number, share = 1): Rect => {
    let w = area.w * share, h = w / aspect;
    if (h > area.h * share) { h = area.h * share; w = h * aspect; }
    return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h, r: 0 };
  };

  function target(): Layout {
    const W = innerWidth, H = innerHeight;
    const open = app.mode !== 'explore';
    const cx = open && !small() ? (W - 348) / 2 : W / 2;
    const R = small() ? Math.max(430, W * 1.05) : clamp(W * 0.62, 640, 1200);
    const cy = H + R - hump();
    let r: Rect = { x: 0, y: 0, w: W, h: H, r: 0 };
    if (app.mode === 'create' || app.mode === 'kept') r = small() ? { x: 0, y: 0, w: W, h: H - hump() - sheetH() + 10, r: 0 } : { x: 0, y: 0, w: W - 348, h: H, r: 0 };
    if (app.mode === 'frame' || app.mode === 'export') {
      const a = zone();
      const pad = small() ? 16 : 44;
      r = fit({ x: a.x + pad, y: a.y, w: a.w - pad * 2, h: a.h }, app.device.w / app.device.h, small() ? 0.98 : 0.97);
      r.r = app.device.corner * Math.min(r.w, r.h);
    }
    return { ...r, cx, cy, R };
  }
  function pairRects(): { a: Rect; b: Rect } {
    const a = zone();
    const pad = small() ? 14 : 48;
    const area = { x: a.x + pad, y: a.y, w: a.w - pad * 2, h: a.h };
    const desk = DEVICES.find((d) => d.id === 'desktop')!, phone = pairPhone();
    const d = fit(area, desk.w / desk.h, 0.96);
    const ph = Math.min(area.h * 0.94, d.h * (small() ? 1.02 : 0.9)), pw = ph * (phone.w / phone.h);
    // The phone stands in front, overlapping the corner of the desktop.
    const wide = d.w + pw * 0.42;
    const k = Math.min(1, area.w / wide);
    d.w *= k; d.h *= k;
    const w2 = pw * k, h2 = ph * k;
    d.x = area.x + (area.w - (d.w + w2 * 0.42)) / 2; d.y = area.y + (area.h - d.h) / 2 - h2 * 0.03;
    d.r = desk.corner * d.h;
    return { a: d, b: { x: d.x + d.w - w2 * 0.58, y: d.y + d.h - h2 * 0.94, w: w2, h: h2, r: phone.corner * w2 } };
  }
  const pairPhone = () => (app.device.kind === 'android' ? app.device : DEVICES[0]);
  const pairOn = () => app.pair && (app.mode === 'frame' || app.mode === 'export');

  let moving: gsap.core.Tween | undefined;
  function relayout(animate = true) {
    const t = target();
    const pair = pairOn();
    if (pair) {
      const p = pairRects();
      if (!stage.pair) {
        const from: Rect = { ...stage.layout };
        stage.pair = { a: { x: from.x, y: from.y, w: from.w, h: from.h, r: from.r }, b: { ...p.b, y: p.b.y + 60 } };
        stage.pairFade.v = 0;
      }
      const now = stage.pair;
      const d = animate && !stage.reduced ? 0.95 : 0;
      gsap.killTweensOf([now.a, now.b, stage.pairFade]);
      gsap.to(now.a, { ...p.a, duration: d, ease: 'expo.inOut' });
      gsap.to(now.b, { ...p.b, duration: d, delay: d * 0.35, ease: 'expo.out' });
      gsap.to(stage.pairFade, { v: 1, duration: d * 0.5, delay: d * 0.4 });
      Object.assign(t, p.a);
    } else if (stage.pair) {
      gsap.killTweensOf([stage.pair.a, stage.pair.b, stage.pairFade]);
      Object.assign(stage.layout, stage.pair.a);
      stage.pair = null;
    }
    moving?.kill();
    moving = gsap.to(stage.layout, { ...t, duration: animate && !stage.reduced ? 0.95 : 0, ease: 'expo.inOut', onUpdate: () => { stage.poke(); place(); }, onComplete: () => { stage.poke(); place(); judgeSoon(); if (pair) setTimeout(place, 400); } });
    if (!animate) place();
    screens();
  }

  function place() {
    const l = stage.layout;
    const el = dial.canvas;
    el.style.clipPath = `circle(${l.R + 14}px at ${l.cx}px ${l.cy - (innerHeight - 190)}px)`;
    $('#hub').style.left = $('#stamp').style.left = `${l.cx}px`;
    const rects = stage.pair ? [stage.pair.a, stage.pair.b] : [l];
    document.querySelectorAll<HTMLElement>('.screen').forEach((s, i) => {
      const r = rects[i];
      s.hidden = !r;
      if (!r) return;
      const d = stage.pair ? (i ? pairPhone() : DEVICES.find((x) => x.id === 'desktop')!) : app.device;
      s.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;--r:${r.r}px;--b:${d.bezel * Math.min(r.w, r.h)}px`;
      if (stage.pair && !i) {
        // The desktop's frame passes behind the phone.
        const p = stage.pair.b, g = pairPhone().bezel * p.w + 2, x = p.x - r.x - g, y = p.y - r.y - g, w = p.w + g * 2, h = p.h + g * 2, c = p.r + g;
        s.style.clipPath = `path(evenodd, "M-60 -60H${r.w + 60}V${r.h + 60}H-60ZM${x + c} ${y}h${w - 2 * c}a${c} ${c} 0 0 1 ${c} ${c}v${h - 2 * c}a${c} ${c} 0 0 1 ${-c} ${c}h${2 * c - w}a${c} ${c} 0 0 1 ${-c} ${-c}v${2 * c - h}a${c} ${c} 0 0 1 ${c} ${-c}Z")`;
      }
    });
    const g = rects[0];
    $('.guides').style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px`;
    dial.draw();
  }

  function screens() {
    const list = document.querySelectorAll<HTMLElement>('.screen');
    const desk = DEVICES.find((d) => d.id === 'desktop')!;
    const show = app.mode === 'frame' ? app.view : 'none';
    if (pairOn()) {
      list[0].innerHTML = overlayHTML(desk, show === 'none' ? 'none' : 'home');
      list[1].innerHTML = overlayHTML(pairPhone(), show);
      stage.zones.wide = zoneOf(desk, 'home'); stage.zones.tall = zoneOf(pairPhone(), app.view);
    } else {
      const v = app.device.views.some((x) => x.id === show) ? show : show === 'none' ? 'none' : app.device.views[0].id;
      list[0].innerHTML = overlayHTML(app.device, v);
      list[1].innerHTML = '';
      stage.zones[shapeOfDevice(app.device)] = zoneOf(app.device, app.view);
    }
  }

  /* ---------- Colour of the room ---------- */

  let tone = toneOf(store.current);
  function paintRoom() {
    tone = toneOf(store.current);
    const s = document.documentElement.style;
    s.setProperty('--ground', tone.ground); s.setProperty('--ink', tone.ink); s.setProperty('--accent', tone.accent);
    s.setProperty('--onaccent', contrast(luminance(tone.accent), luminance('#0c0a10')) > 5 ? '#0c0a10' : '#ffffff');
    dial.tone = tone;
    stage.setGround(tone.ground);
    dial.draw(true);
  }

  /** Judge the picture itself, then set the lettering on it to whichever ink reads best. */
  let judging = 0;
  function judgeSoon(ms = 260) { clearTimeout(judging); judging = window.setTimeout(() => void judge(), ms); }
  const lumaAt = (px: Uint8Array, x: number, y: number) => {
    const i = (y * 64 + x) * 4;
    return 0.2126 * toLinear(px[i] / 255) + 0.7152 * toLinear(px[i + 1] / 255) + 0.0722 * toLinear(px[i + 2] / 255);
  };
  const stats = (px: Uint8Array, x0: number, x1: number, y0: number, y1: number) => {
    const v: number[] = [];
    for (let y = Math.floor(y0 * 64); y < Math.min(64, y1 * 64); y++) for (let x = Math.floor(x0 * 64); x < Math.min(64, x1 * 64); x++) v.push(lumaAt(px, x, Math.max(0, y)));
    v.sort((a, b) => a - b);
    return { lo: v[Math.floor(v.length * 0.1)], hi: v[Math.floor(v.length * 0.9)], mid: v[v.length >> 1] };
  };
  const reading = (px: Uint8Array, z: [number, number, number]) => {
    const s = stats(px, 0.12, 0.88, Math.max(0, z[0] - z[1]), Math.min(1, z[0] + z[1]));
    const white = contrast(1, s.hi), black = contrast(0, s.lo);
    return { white, black, best: Math.max(white, black), ink: white * 1.25 >= black ? 'White' : 'Black' };
  };
  async function judge(early = false) {
    if (stage.hold || (stage.turning && !early)) return judgeSoon();
    const l = stage.layout;
    const doc = store.current;
    if (app.mode === 'explore' || app.mode === 'create' || app.mode === 'kept') {
      const px = await engine.sample(lookOf(doc, l.w / l.h), stage.phase, l.w, l.h, stage.zones[shapeOf(l.w / l.h)]);
      const t = small() ? stats(px, 0, 0.9, 0.52, 0.8) : stats(px, 0, 0.5, 0.6, 0.98);
      const h = stats(px, 0, 1, 0, 0.09);
      const inkFor = (s: { lo: number; hi: number }) => contrast(1, s.hi) * 1.35 >= contrast(0, s.lo);
      const set = (el: HTMLElement, white: boolean) => { el.style.setProperty('--on', white ? '#fff' : '#100e0a'); el.style.setProperty('--halo', white ? 'rgb(0 0 0 / .4)' : 'rgb(255 255 255 / .5)'); };
      set($('#title'), inkFor(t)); set($('#hint'), inkFor(stats(px, 0.2, 0.8, 0.35, 0.5))); set($('#top'), inkFor(h));
      // On a loud passage, let the letters sit on a soft pool of the opposite tone.
      const weak = Math.max(contrast(1, t.hi), contrast(0, t.lo)) < 4.5;
      $('#title').classList.toggle('pooled', weak);
      $('#top').classList.toggle('pooled', Math.max(contrast(1, h.hi), contrast(0, h.lo)) < 4.5);
    } else {
      $('#top').style.setProperty('--on', tone.ink);
      $('#top').classList.remove('pooled');
    }
    const el = document.querySelector<HTMLElement>('[data-read]');
    if (el) {
      const d = readDevice();
      const px = await engine.sample(lookOf(doc, d.w / d.h), stage.phase, d.w, d.h, stage.zones[shapeOfDevice(d)]);
      const r = reading(px, stage.zones[shapeOfDevice(d)]);
      const word = r.best >= 7 ? 'Very clear' : r.best >= 4.5 ? 'Clear' : r.best >= 3 ? 'Readable, only just' : 'Hard to read';
      el.innerHTML = `<span class="dot" style="background:${r.ink === 'White' ? '#17150f' : '#fff'};color:${r.ink === 'White' ? '#fff' : '#17150f'}">12</span><p><b>${word}</b>${r.ink} text, ${r.best.toFixed(1)} to 1</p>`;
    }
  }
  /** In a pair, the reading follows whichever screen was touched last. */
  let pairFocus: Shape = 'tall';
  const readDevice = (): Device => (pairOn() ? (pairFocus === 'tall' ? pairPhone() : DEVICES.find((d) => d.id === 'desktop')!) : app.device);

  /* ---------- What the ring measures ---------- */

  const pieces: Scale = {
    id: 'pieces', name: 'Collection', pitch: 0, min: 0, max: ARTS.length - 1, loop: true, major: 1, minor: 0.1,
    label: (v) => ARTS[wrap(Math.round(v))].name, value: () => stage.x, text: () => ARTS[wrap(Math.round(stage.target))].name,
    begin: () => { stage.dragging = true; hush(); },
    input: (v) => { stage.x = v; stage.poke(); },
    end: (vel) => { stage.dragging = false; stage.target = Math.round(stage.x + clamp(vel * 0.16, -1, 1)); stage.settle(); },
    step: (d) => { hush(); stage.turn(d); },
  };
  let lastTick = 0;
  const time: Scale = {
    id: 'time', name: 'Moment in the loop', pitch: 0, min: 0, max: 0, loop: true, major: 1, minor: 0.1,
    label: (v) => { const L = store.def.loop; return `${wrap(Math.round(v), L)}s`; },
    value: () => stage.phase * store.def.loop, text: () => `${(wrap(stage.phase, 1) * store.def.loop).toFixed(1)} of ${store.def.loop} seconds`,
    input: (v) => { stage.phase = v / store.def.loop; const k = Math.round(v * 10); if (k !== lastTick) { lastTick = k; k % 10 ? sound.tick() : sound.detent(); } stage.poke(); },
    end: (vel) => {
      if (Math.abs(vel) > 0.6 && !stage.reduced) gsap.to(stage, { phase: stage.phase + (vel * 0.35) / store.def.loop, duration: 1.1, ease: 'power3.out', onUpdate: () => stage.poke(), onComplete: () => judgeSoon() });
      judgeSoon();
    },
    step: (d) => { stage.phase += (d * 0.05) / store.def.loop; sound.tick(); stage.poke(); judgeSoon(); },
  };
  const common = [
    { id: 'motion', label: 'Movement', min: 0, max: 1.8, value: 1, ends: undefined }, { id: 'grain', label: 'Grain', min: 0, max: 1, value: 0.16, ends: undefined },
  ];
  const paramOf = (id: string) => [...store.def.params, ...common].find((p) => p.id === id)!;
  const readParam = (id: string) => (id === 'motion' ? store.current.motion : id === 'grain' ? store.current.grain : store.current.params[id]);
  const writeParam = (id: string, v: number) => {
    const p = paramOf(id) as ArtDef['params'][number];
    v = clamp(p.step ? Math.round(v / p.step) * p.step : v, p.min, p.max);
    if (id === 'motion') store.current.motion = v; else if (id === 'grain') store.current.grain = v; else store.current.params[id] = v;
    store.touch();
  };
  const show = (id: string, v = readParam(id)) => {
    const p = paramOf(id) as ArtDef['params'][number];
    if (/light|angle/.test(id)) return `${Math.round((v * 180) / Math.PI)}°`;
    if (p.step) return String(Math.round(v));
    return String(Math.round(((v - p.min) / (p.max - p.min)) * 100));
  };
  function paramScale(id: string): Scale {
    const p = paramOf(id), span = p.max - p.min;
    let detent = Math.round(((readParam(id) - p.min) / span) * 50);
    const unit = span / 100;
    // The ring carries the raw position so whole-number controls still turn smoothly.
    let raw = readParam(id);
    const stepped = !!(p as any).step;
    return {
      id: `p-${store.current.art}-${id}`, name: p.label, pitch: 1.5 / span, min: p.min, max: p.max, major: unit * 10, minor: unit * 2,
      label: (v) => { const n = Math.round((v - p.min) / unit); return n % 20 ? '·' : show(id, v); },
      value: () => { const v = readParam(id); if (!dial.hot || !stepped) raw = v; return raw; },
      text: () => show(id),
      input: (v) => { raw = v; writeParam(id, v); const k = Math.round(((v - p.min) / span) * 50); if (k !== detent) { detent = k; sound.tick(); } },
      end: () => store.commit(),
      step: (d) => { writeParam(id, readParam(id) + d * (stepped ? (p as any).step : unit * 2)); sound.tick(); store.commit(); },
    };
  }
  const devices: Scale = (() => {
    let x = 0;
    return {
      id: 'devices', name: 'Device', pitch: 0, min: 0, max: DEVICES.length - 1, major: 1, minor: 0.1,
      label: (v) => DEVICES[clamp(Math.round(v), 0, DEVICES.length - 1)].name,
      value: () => (dial.hot ? x : DEVICES.indexOf(app.device)), text: () => app.device.name,
      begin: () => { x = DEVICES.indexOf(app.device); },
      input: (v) => { const was = Math.round(x); x = v; const n = Math.round(v); if (n !== was) { sound.detent(); pickDevice(DEVICES[n]); } },
      end: () => dial.draw(true),
      step: (d) => pickDevice(DEVICES[clamp(DEVICES.indexOf(app.device) + d, 0, DEVICES.length - 1)]),
    };
  })();
  function chooseScale() {
    const half = Math.acos(clamp(1 - hump() / stage.layout.R, -1, 1));
    pieces.pitch = small() ? half * 0.82 : Math.min(half * 0.62, 0.3);
    devices.pitch = pieces.pitch;
    time.pitch = small() ? 0.2 : 0.115;
    const s = app.mode === 'create' && app.param ? paramScale(app.param)
      : !stage.playing && app.mode !== 'frame' && app.mode !== 'export' ? time
        : (app.mode === 'frame' || app.mode === 'export') && !app.pair ? devices
          : !stage.playing ? time : pieces;
    dial.set(s);
    gsap.killTweensOf(dial.swap);
    if (dial.swap.v < 1) gsap.to(dial.swap, { v: 1, duration: stage.reduced ? 0 : 0.5, ease: 'power3.out', onUpdate: () => dial.draw() });
    dial.draw(true);
  }

  /* ---------- Panel ---------- */

  const thumbs = new Map<string, string>();
  let thumbQueue: Promise<unknown> = Promise.resolve();
  function thumb(doc: Doc, el: HTMLElement) {
    const code = encodeDoc(doc);
    const hit = thumbs.get(code);
    if (hit) { el.style.backgroundImage = `url(${hit})`; return; }
    thumbQueue = thumbQueue.then(async () => {
      if (!el.isConnected || stage.hold) return;
      const w = 128, h = 192;
      const px = await engine.readRegion(lookOf(doc, w / h), 0.12, { w, h }, { x: 0, y: 0, w, h }, 1, stage.zones.tall);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px as Uint8Array<ArrayBuffer>), w, h), 0, 0);
      const url = c.toDataURL('image/jpeg', 0.86);
      if (thumbs.size > 160) thumbs.clear();
      thumbs.set(code, url);
      el.style.backgroundImage = `url(${url})`;
      stage.poke();
    }).catch(() => {});
  }
  const presetIndex = () => {
    const c = store.current;
    return store.def.presets.findIndex((p) => p.seed === c.seed && p.palette.every((h, i) => h === c.palette[i]) && store.def.params.every((d) => Math.abs((p.params?.[d.id] ?? d.value) - c.params[d.id]) < 1e-6));
  };
  const applyPreset = (i: number) => {
    const d = docFrom(store.def, i);
    d.framing = structuredClone(store.current.framing);
    blend(d);
  };
  /** Travel from one look to another instead of cutting. Only numbers travel; a new seed cuts at the flash. */
  let blending: gsap.core.Tween | undefined;
  function blend(to: Doc) {
    blending?.kill();
    const from = copyDoc(store.current);
    const same = from.art === to.art;
    if (!same || stage.reduced) { store.set(to); store.commit(); return; }
    const k = { t: 0 };
    blending = gsap.to(k, {
      t: 1, duration: 0.7, ease: 'power3.inOut',
      onUpdate: () => {
        const n = copyDoc(to);
        n.seed = from.seed + (to.seed - from.seed) * (k.t < 1 ? Math.round(k.t) : 1);
        for (const p of store.def.params) if (!p.step) n.params[p.id] = from.params[p.id] + (to.params[p.id] - from.params[p.id]) * k.t;
        n.grain = from.grain + (to.grain - from.grain) * k.t;
        n.palette = to.palette.map((c, i) => (k.t >= 1 ? c : mixHex(from.palette[i], c, k.t))) as Palette;
        store.set(n);
      },
      onComplete: () => { store.set(copyDoc(to)); store.commit(); judgeSoon(); },
    });
  }

  const panel = $('#panel'), sheet = $('#sheet');
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const row = (id: string) => {
    const p = paramOf(id);
    const ends = (p as any).ends ? `, from ${(p as any).ends[0]} to ${(p as any).ends[1]}` : '';
    return `<label class="row" data-param="${id}"><span>${p.label}</span><output></output><input type="range" min="${p.min}" max="${p.max}" step="${(p as any).step ?? (p.max - p.min) / 400}" aria-label="${p.label}${ends}" /></label>`;
  };
  const seg = (name: string, items: [string, string][], current: string) =>
    `<div class="seg" role="group" aria-label="${name}">${items.map(([v, l]) => `<button type="button" data-${name.toLowerCase().replace(/\W/g, '')}="${v}" aria-pressed="${v === current}">${l}</button>`).join('')}</div>`;

  function build() {
    const def = store.def;
    panel.hidden = app.mode === 'explore';
    if (app.mode === 'explore') return;
    const top = sheet.scrollTop;
    if (app.mode === 'create') {
      sheet.innerHTML = `<h3>${def.name}</h3>
        <div class="thumbs">${def.presets.map((p, i) => `<button type="button" data-preset="${i}"><span class="pic"></span>${esc(p.name)}</button>`).join('')}</div>
        <h4>Colour <button type="button" data-do="hue">Shift all</button></h4>
        <div class="stops">${store.current.palette.map((c, i) => `<label style="background:${c}"><input type="color" value="${c}" data-stop="${i}" aria-label="${['Shadow', 'Deep', 'Middle', 'Light', 'Highlight'][i]} colour" /></label>`).join('')}</div>
        <h4>Material <button type="button" data-do="reset">Reset</button></h4>
        ${def.params.map((p) => row(p.id)).join('')}
        <h4>Finish</h4>${common.map((p) => row(p.id)).join('')}
        <h4>Variation</h4>
        <div class="pairline"><button type="button" class="act" data-seed="-1" aria-label="Previous variation">Back</button><button type="button" class="act" data-seed="0" data-seedno aria-label="Random variation"></button><button type="button" class="act" data-seed="1" aria-label="Next variation">Next</button></div>
        <h4>Dragging the picture moves</h4>${seg('Drag', [['place', 'Position'], ['shape', grabNames()]], app.drag)}`;
      sheet.querySelectorAll<HTMLElement>('.pic').forEach((el, i) => thumb(docFrom(def, i), el));
    } else if (app.mode === 'frame') {
      const d = app.device;
      sheet.innerHTML = `<h3>${app.pair ? 'Matching pair' : d.name}</h3>
        ${app.pair ? '<p>One artwork, composed twice. Drag inside either screen to place it.</p>' : ''}
        <div class="pairline"><button type="button" class="act" data-do="pair" aria-pressed="${app.pair}">${app.pair ? 'Back to one screen' : 'Make a matching pair'}</button></div>
        ${app.pair ? '' : `<h4>Device</h4><ul class="list">${DEVICES.map((x) => `<li><button type="button" data-device="${x.id}" aria-pressed="${x === d}"><span>${x.name}</span><span>${x.id === 'custom' ? `${x.w} × ${x.h}` : `${x.w} × ${x.h}`}</span></button></li>`).join('')}</ul>`}
        ${!app.pair && d.id === 'custom' ? dims() : ''}
        ${d.views.length > 1 || app.pair ? `<h4>Show</h4>${seg('View', (app.pair ? pairPhone() : d).views.map((v) => [v.id, v.label.replace(' Screen', '').replace('Artwork only', 'Nothing')]), app.view)}` : ''}
        <h4>${readDevice().w > readDevice().h ? 'Behind the menu bar' : 'Behind the clock'}</h4><div class="read" data-read></div>
        <label class="row" data-frame="quiet"><span>Quiet zone</span><output></output><input type="range" min="0" max="1" step="0.01" aria-label="Quiet zone, calms the picture behind system text" /></label>
        <label class="row" data-frame="zoom"><span>Zoom</span><output></output><input type="range" min="0.4" max="3.2" step="0.01" aria-label="Zoom" /></label>
        <label class="row" data-frame="turn"><span>Rotation</span><output></output><input type="range" min="-3.14" max="3.14" step="0.01" aria-label="Rotation" /></label>
        <div class="pairline"><button type="button" class="act" data-do="compose">Compose for me</button><button type="button" class="act" data-do="recentre">Reset</button></div>
        <div class="pairline"><button type="button" class="act" data-do="guides" aria-pressed="${body.classList.contains('guided')}">Thirds</button></div>`;
    } else if (app.mode === 'export') buildExport();
    else {
      sheet.innerHTML = `<h3>Kept</h3>${store.favourites.length ? `<div class="thumbs">${store.favourites.map((f, i) => `<button type="button" data-kept="${i}"><span class="pic"></span>${esc(f.name)}</button>`).join('')}</div>` : '<p>Nothing kept yet. When a frame feels right, press the bookmark at the top and it will wait for you here.</p>'}`;
      sheet.querySelectorAll<HTMLElement>('.pic').forEach((el, i) => { const d = decodeDoc(store.favourites[i].code); if (d) thumb(d.doc, el); });
    }
    sheet.scrollTop = top;
    sync();
  }
  const dims = () => { const c = app.device; return `<div class="dims"><input type="number" inputmode="numeric" min="64" max="16384" value="${c.w}" data-dim="w" aria-label="Width in pixels" /><span>×</span><input type="number" inputmode="numeric" min="64" max="16384" value="${c.h}" data-dim="h" aria-label="Height in pixels" /></div>`; };
  const grabNames = () => { const [a, b] = store.def.grab.map((id) => store.def.params.find((p) => p.id === id)?.label ?? ''); return [a, b].filter(Boolean).map((s, i) => (i ? s.toLowerCase() : s)).join(' and '); };

  function sync() {
    const c = store.current;
    const pi = presetIndex();
    $('#moods').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === pi)));
    ($('#t-undo') as HTMLButtonElement).disabled = !store.canUndo;
    ($('#t-redo') as HTMLButtonElement).disabled = !store.canRedo;
    $('#t-keep').setAttribute('aria-pressed', String(store.isFavourite));
    sheet.querySelectorAll('[data-preset]').forEach((b, i) => b.setAttribute('aria-pressed', String(i === pi)));
    sheet.querySelectorAll<HTMLElement>('[data-param]').forEach((r) => {
      const id = r.dataset.param!, p = paramOf(id), v = readParam(id);
      const i = $<HTMLInputElement>('input', r);
      if (document.activeElement !== i || !pressed) i.value = String(v);
      i.setAttribute('aria-valuetext', show(id));
      $('output', r).textContent = show(id);
      r.style.setProperty('--v', String((v - p.min) / (p.max - p.min)));
      r.classList.toggle('on', app.param === id);
    });
    sheet.querySelectorAll<HTMLElement>('[data-stop]').forEach((el) => { const h = c.palette[+el.dataset.stop!]; (el as HTMLInputElement).value = h; el.parentElement!.style.background = h; });
    const no = sheet.querySelector('[data-seedno]'); if (no) no.textContent = `No. ${c.seed}`;
    const f = c.framing[focusShape()];
    sheet.querySelectorAll<HTMLElement>('[data-frame]').forEach((r) => {
      const id = r.dataset.frame as 'quiet' | 'zoom' | 'turn', i = $<HTMLInputElement>('input', r);
      if (document.activeElement !== i || !pressed) i.value = String(f[id]);
      $('output', r).textContent = id === 'zoom' ? `${f.zoom.toFixed(2)}×` : id === 'turn' ? `${Math.round((f.turn * 180) / Math.PI)}°` : String(Math.round(f.quiet * 100));
      r.style.setProperty('--v', String((f[id] - +i.min) / (+i.max - +i.min)));
    });
  }
  const focusShape = (): Shape => (pairOn() ? pairFocus : app.mode === 'frame' || app.mode === 'export' ? shapeOfDevice(app.device) : shapeOf(stage.layout.w / stage.layout.h));

  let pressed = false;
  addEventListener('pointerdown', () => { pressed = true; }, true);
  addEventListener('pointerup', () => { pressed = false; }, true);
  addEventListener('pointercancel', () => { pressed = false; }, true);

  sheet.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    const param = el.closest<HTMLElement>('[data-param]')?.dataset.param;
    const frame = el.closest<HTMLElement>('[data-frame]')?.dataset.frame as 'quiet' | undefined;
    if (param) { if (app.param !== param) { app.param = param; chooseScale(); } writeParam(param, +el.value); }
    else if (frame) { store.current.framing[focusShape()][frame] = +el.value; store.touch(); judgeSoon(); }
    else if (el.dataset.stop) { store.current.palette[+el.dataset.stop] = el.value; store.touch(); paintRoom(); }
    else if (el.dataset.dim) {
      const v = Math.round(+el.value);
      if (v >= 64 && v <= 16384) { (app.device as any)[el.dataset.dim] = v; app.size = { w: app.device.w, h: app.device.h, name: 'Custom' }; relayout(); syncExport(); }
    }
  });
  sheet.addEventListener('change', (e) => { store.commit(); if ((e.target as HTMLElement).dataset.stop) judgeSoon(); });
  sheet.addEventListener('pointerdown', (e) => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('[data-param]')?.dataset.param;
    if (p && p !== app.param) { app.param = p; chooseScale(); sync(); }
  });
  sheet.addEventListener('focusin', (e) => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('[data-param]')?.dataset.param;
    if (p && p !== app.param) { app.param = p; chooseScale(); sync(); }
  });
  sheet.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.preset) applyPreset(+d.preset);
    else if (d.kept) { const k = decodeDoc(store.favourites[+d.kept].code); if (k) open(k.doc); }
    else if (d.seed) { store.current.seed = d.seed === '0' ? 1 + Math.floor(Math.random() * 998) : clamp(store.current.seed + +d.seed, 1, 999); store.touch(); store.commit(); sound.detent(); judgeSoon(); }
    else if (d.drag) { app.drag = d.drag as 'place'; build(); }
    else if (d.device) pickDevice(DEVICES.find((x) => x.id === d.device)!);
    else if (d.view) { app.view = d.view as Overlay; screens(); build(); judgeSoon(0); }
    else if (d.do === 'reset') { const i = presetIndex(); const doc = docFrom(store.def, Math.max(0, i)); doc.palette = [...store.current.palette]; doc.seed = store.current.seed; doc.framing = structuredClone(store.current.framing); blend(doc); }
    else if (d.do === 'hue') { const n = copyDoc(store.current); n.palette = shiftPalette(n.palette, 0.62); blend(n); }
    else if (d.do === 'pair') { app.pair = !app.pair; if (app.pair) { app.view = app.view === 'none' ? 'lock' : app.view; sound.lock(); } relayout(); chooseScale(); build(); }
    else if (d.do === 'recentre') { store.current.framing[focusShape()] = { ...NEUTRAL }; store.touch(); store.commit(); judgeSoon(0); }
    else if (d.do === 'guides') { body.classList.toggle('guided'); build(); }
    else if (d.do === 'compose') void compose();
    else exportClick(b);
  });

  function pickDevice(d: Device) {
    if (d === app.device) return;
    app.device = d;
    const s = d.id === 'custom' ? { name: 'Custom', w: d.w, h: d.h } : d.sizes.find((x) => x.w === d.w) ?? d.sizes[0];
    app.size = { ...s };
    if (!d.views.some((v) => v.id === app.view)) app.view = d.views[0].id;
    relayout(); build(); dial.draw(true); dial.aria(); judgeSoon();
  }

  /** Try a handful of framings, score what the system text would sit on, and glide to the best. */
  async function compose() {
    const d = readDevice(), shape = shapeOfDevice(d), z = stage.zones[shape];
    const doc = store.current, start = { ...doc.framing[shape] };
    let best = { score: -Infinity, f: start };
    const tries = [{ ...NEUTRAL }, start];
    for (const x of [-0.45, 0, 0.45]) for (const y of [-0.6, -0.25, 0.25]) for (const zoom of [0.86, 1.25]) tries.push({ x, y, zoom, turn: 0, quiet: 0 });
    for (const f of tries) {
      const look = { ...lookOf(doc, d.w / d.h), ...f, quiet: 0 };
      const px = await engine.sample(look, stage.phase, d.w, d.h, z);
      const r = reading(px, z);
      const s = stats(px, 0.1, 0.9, Math.max(0, z[0] - z[1]), Math.min(1, z[0] + z[1]));
      const rest = shape === 'tall' ? stats(px, 0, 1, 0.38, 0.9) : stats(px, 0.1, 0.9, 0.15, 0.85);
      const score = Math.min(r.best, 9) - (Math.sqrt(s.hi) - Math.sqrt(s.lo)) * 5 + (Math.sqrt(rest.hi) - Math.sqrt(rest.lo)) * 5 - Math.hypot(f.x, f.y) * 0.8;
      if (score > best.score) best = { score, f: { ...f } };
    }
    // Only quieten as much as is still needed.
    const px = await engine.sample({ ...lookOf(doc, d.w / d.h), ...best.f, quiet: 0 }, stage.phase, d.w, d.h, z);
    best.f.quiet = reading(px, z).best < 4.5 ? 0.6 : 0;
    const f = store.current.framing[shape];
    sound.lock();
    // Tween a stand-in: GSAP marks what it animates, and the document has to stay plain data.
    const from = { ...f }, k = { t: 0 };
    gsap.to(k, { t: 1, duration: stage.reduced ? 0 : 0.9, ease: 'expo.inOut', onUpdate: () => { for (const id of ['x', 'y', 'zoom', 'turn', 'quiet'] as const) f[id] = from[id] + (best.f[id] - from[id]) * k.t; store.touch(); }, onComplete: () => { store.commit(); judgeSoon(0); } });
  }

  /* ---------- Export ---------- */

  let job: AbortController | null = null;
  let exporter: typeof import('./exporter') | null = null;
  const files: Record<StillType, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  function clipSize(s = app.size) {
    const k = Math.min(1, app.clipScale / Math.min(s.w, s.h));
    return { w: Math.round((s.w * k) / 2) * 2, h: Math.round((s.h * k) / 2) * 2 };
  }
  function targets(): { w: number; h: number; name: string }[] {
    if (!app.pair) return [app.size];
    const p = pairPhone();
    return [{ name: 'phone', w: p.w, h: p.h }, { name: 'desktop', w: 3840, h: 2160 }];
  }
  function buildExport() {
    const d = app.device;
    const tall = d.w < d.h || app.pair;
    if (app.kind === 'live' && !tall) app.kind = 'still';
    sheet.innerHTML = `<h3>Export</h3>${seg('Kind', [['still', 'Still'], ['loop', 'Loop'], ['live', 'Live Photo']], app.kind)}
      ${app.pair ? `<p style="margin-top:16px">${app.kind === 'live' ? 'The phone half of your pair.' : 'Both halves of your pair, each with its own composition.'}</p>` : d.id === 'custom' ? `<h4>Size</h4>${dims()}` : `<h4>Size</h4><ul class="list">${d.sizes.map((s) => `<li><button type="button" data-size="${s.w}x${s.h}" aria-pressed="${s.w === app.size.w && s.h === app.size.h}"><span>${s.name}</span><span>${s.w} × ${s.h}</span></button></li>`).join('')}</ul>`}
      ${app.kind === 'still' ? `<h4>Format</h4>${seg('Still', [['image/png', 'PNG'], ['image/jpeg', 'JPEG'], ['image/webp', 'WebP']], app.still)}` : ''}
      ${app.kind === 'loop' ? `<h4>Length</h4>${seg('Seconds', [['5', '5 s'], ['10', '10 s'], ['15', '15 s'], ['30', '30 s']], String(app.seconds))}
        <h4>Frames per second</h4>${seg('Fps', [['30', '30'], ['60', '60']], String(app.fps))}
        <h4>Detail</h4>${seg('Clip', [['720', '720p'], ['1080', '1080p'], ['2160', '4K']], String(app.clipScale))}
        <h4>Format</h4>${seg('Container', [['mp4', 'MP4'], ['webm', 'WebM']], app.container)}` : ''}
      <button type="button" class="go" data-do="export"><i></i><b></b></button>
      <div class="note" style="margin-top:14px"></div>`;
    syncExport();
  }
  async function syncExport() {
    const go = sheet.querySelector<HTMLButtonElement>('.go');
    if (!go || job) return;
    exporter ??= await import('./exporter');
    if (!go.isConnected) return;
    const label = $('b', go), note = $('.note', sheet), t = targets();
    const kind = app.kind, s = t[0];
    go.disabled = false;
    if (kind === 'still') {
      label.textContent = app.pair ? 'Save both images' : `Save ${files[app.still].toUpperCase()}, ${s.w} × ${s.h}`;
      const ok = t.every((x) => exporter!.canHold(x.w, x.h));
      go.disabled = !ok;
      note.innerHTML = ok ? '<p>Drawn fresh at this size, not enlarged from the screen.</p>' : '<p>This browser cannot hold an image that large. Choose a smaller size, or open Wallshader on a desktop computer.</p>';
    } else if (kind === 'loop') {
      const c = clipSize(s);
      label.textContent = app.pair ? 'Save both loops' : `Save ${app.container.toUpperCase()}, ${c.w} × ${c.h}`;
      for (const k of ['mp4', 'webm'] as Container[]) {
        const can = await exporter.codecFor(k, c.w, c.h, app.fps);
        const b = sheet.querySelector<HTMLButtonElement>(`[data-container="${k}"]`);
        if (b) b.disabled = !can;
        if (k === app.container) {
          go.disabled = !can;
          const pace = (Math.max(1, Math.round(app.seconds / store.def.loop)) * store.def.loop) / app.seconds;
          note.innerHTML = can ? (pace > 1.3 || pace < 0.77 ? `<p>One full loop of ${store.def.name} takes ${store.def.loop} seconds, so at this length it moves ${pace.toFixed(1)} times the usual speed.</p>` : '') + '<p>The last frame leads back into the first, so it repeats without a seam. Android and desktop wallpaper apps can use this file directly.</p><p>iPhone does not accept video as wallpaper. For that, use Live Photo.</p>'
            : `<p>This browser cannot encode ${k.toUpperCase()} at this size. Try ${k === 'mp4' ? 'WebM' : 'MP4'} or a smaller size.</p>`;
        }
      }
    } else {
      const codec = await exporter.codecFor('mov', 1080, 1920, 30);
      go.disabled = !codec;
      label.textContent = 'Save Live Photo pair';
      note.innerHTML = !codec ? '<p>This browser cannot encode the movie half of a Live Photo. Safari and Chrome on a recent Mac can.</p>'
        : `<p>You get a zip holding a photo and a three second movie that settles on your captured frame. They share one identifier, which is what makes them a Live Photo.</p>
        <p><b>To use it:</b> on a Mac, unzip and drag both files into Photos together. It then reaches your iPhone through iCloud or AirDrop.</p>
        <p><b>Good to know:</b> a website cannot save a Live Photo straight to an iPhone. It will play in Photos, but Lock Screen motion is not guaranteed: iOS checks for private camera data that Apple does not document. The still always works.${codec === 'avc' ? ' This browser writes H.264, which the Lock Screen is reported to refuse; Safari can write HEVC.' : ''}</p>`;
    }
    body.dataset.busy = '';
  }
  function exportClick(b: HTMLButtonElement) {
    const d = b.dataset;
    if (d.do === 'export') { if (job) { job.abort(); return; } void run(); return; }
    if (job) return;
    if (d.kind) app.kind = d.kind as 'still';
    else if (d.size) { const [w, h] = d.size.split('x').map(Number); app.size = { ...app.device.sizes.find((s) => s.w === w && s.h === h)! }; if (app.device.w !== w) { app.device.w = w; app.device.h = h; relayout(); } }
    else if (d.still) app.still = d.still as StillType;
    else if (d.seconds) app.seconds = +d.seconds;
    else if (d.fps) app.fps = +d.fps;
    else if (d.clip) app.clipScale = +d.clip;
    else if (d.container) app.container = d.container as Container;
    else return;
    sound.tick();
    build();
  }
  async function run() {
    const ex = (exporter ??= await import('./exporter'));
    const go = $<HTMLButtonElement>('.go', sheet), label = $('b', go), bar = $('i', go);
    job = new AbortController();
    const { signal } = job;
    const doc = copyDoc(store.current), phase = stage.phase;
    stage.hold = true;
    body.dataset.busy = 'yes';
    const list = app.kind === 'live' ? [app.pair ? targets()[0] : app.size] : targets();
    const t0 = performance.now();
    let whole = 0;
    const progress = (n: number): Progress => (done, note) => {
      whole = (n + done) / list.length;
      const left = whole > 0.04 ? ((performance.now() - t0) / whole) * (1 - whole) / 1000 : 0;
      bar.style.transform = `scaleX(${1 - whole})`;
      label.textContent = `${Math.floor(whole * 100)}%  ${note}${left > 3 ? `, ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.ceil(left)} s`} left` : ''}. Cancel`;
      sweep(whole);
    };
    try {
      const out: { blob: Blob; name: string }[] = [];
      for (const [i, t] of list.entries()) {
        const look = lookOf(doc, t.w / t.h), z = stage.zones[t.w < t.h ? 'tall' : 'wide'];
        const base = `wallshader-${doc.art}-${doc.seed}${app.pair ? `-${t.name}` : ''}`;
        if (app.kind === 'still') out.push({ blob: await ex.exportStill(engine, look, phase, t.w, t.h, app.still, z, progress(i), signal), name: `${base}-${t.w}x${t.h}.${files[app.still]}` });
        else if (app.kind === 'loop') { const c = clipSize(t); out.push({ blob: await ex.exportLoop(engine, look, phase, app.seconds, store.def.loop, app.fps, c.w, c.h, app.container, z, progress(i), signal), name: `${base}-${app.seconds}s-${c.w}x${c.h}.${app.container}` }); }
        else out.push({ blob: (await ex.exportLivePhoto(engine, look, phase, store.def.loop, t.w, t.h, z, progress(i), signal)).zip, name: `${base}-live-photo.zip` });
      }
      label.textContent = 'Saving';
      let kept = 0;
      for (const f of out) { if (await ex.save(f.blob, f.name)) kept++; await new Promise((r) => setTimeout(r, 350)); }
      (window as any).__lastExport = out;
      if (!kept) { say('Not saved. The file is only a press away if you change your mind.'); return; }
      sound.lock();
      stage.hold = false;
      stage.salute();
      const mb = out.reduce((n, f) => n + f.blob.size, 0) / 1e6;
      say(`${out.length > 1 ? 'Both files' : out[0].name} saved, ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`);
    } catch (e) {
      if (e instanceof ex.Cancelled) say('Export cancelled. Nothing was saved.');
      else { console.error(e); say(e instanceof Error && /browser/.test(e.message) ? e.message : 'The export stopped before it finished. Try a smaller size.'); }
    } finally {
      job = null;
      stage.hold = false;
      sweep(0);
      stage.poke();
      if (app.mode === 'export') buildExport();
    }
  }
  addEventListener('beforeunload', (e) => { if (job) e.preventDefault(); });

  /* ---------- Modes ---------- */

  function go(mode: Mode) {
    if (job) { say('An export is running. Cancel it first.'); return; }
    if (mode === app.mode) { if (mode === 'explore') return; mode = 'explore'; }
    app.mode = mode;
    app.param = null;
    body.dataset.mode = mode === 'kept' ? 'create' : mode;
    document.querySelectorAll('[data-go]').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.go === mode)));
    sheet.scrollTop = 0;
    build();
    relayout();
    chooseScale();
    sound.detent();
    if (mode !== 'explore' && !stage.reduced) {
      gsap.killTweensOf(panel);
      gsap.fromTo(panel, small() ? { y: 60, autoAlpha: 0 } : { x: 90, autoAlpha: 0 }, { x: 0, y: 0, autoAlpha: 1, duration: 0.85, delay: 0.12, ease: 'expo.out' });
      gsap.fromTo([...sheet.children], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.028, delay: 0.26, ease: 'power3.out', clearProps: 'opacity,transform' });
    }
    judgeSoon(1100);
  }
  function open(doc: Doc) {
    const i = indexOf(doc.art);
    const from = store.current.art;
    store.docFor(doc.art);
    if (from !== doc.art) { stage.goTo(i); }
    store.set(copyDoc(doc));
    store.commit();
    title(); build();
  }
  document.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go as Mode)));
  $('#mark').addEventListener('click', () => { if (app.mode !== 'explore') go('explore'); });

  function title(animate = true) {
    const def = store.def;
    const nm = $('#name');
    nm.textContent = def.name;
    $('#line').textContent = def.line;
    $('#moods').innerHTML = def.presets.map((p, i) => `<button type="button" data-mood="${i}">${esc(p.name)}</button>`).join('') + (store.favourites.length ? `<button type="button" data-mood="kept">Kept, ${store.favourites.length}</button>` : '');
    document.title = `${def.name}, Wallshader`;
    if (animate && !stage.reduced) {
      gsap.fromTo(nm, { opacity: 0, x: 46, fontStretch: '80%' }, { opacity: 1, x: 0, fontStretch: '125%', duration: 0.9, ease: 'expo.out', overwrite: true });
      gsap.fromTo(['#line', '#moods'], { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.07, delay: 0.16, ease: 'power3.out', overwrite: true });
    }
    sync();
  }
  $('#moods').addEventListener('click', (e) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-mood]')?.dataset.mood;
    if (m === 'kept') go('kept'); else if (m) applyPreset(+m);
  });
  stage.onSettle = (i) => { store.browse(ARTS[i].id); stage.relax(); paintRoom(); title(); app.param = null; if (app.mode !== 'explore') build(); chooseScale(); void judge(true).then(() => judgeSoon(700)); };

  /* ---------- Shutter ---------- */

  $('#gear').innerHTML = Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * Math.PI * 2, r0 = i % 5 ? 26 : 23.5; return `<path d="M${(Math.sin(a) * r0).toFixed(2)} ${(-Math.cos(a) * r0).toFixed(2)}L${(Math.sin(a) * 29).toFixed(2)} ${(-Math.cos(a) * 29).toFixed(2)}"/>`; }).join('');
  let sweepAt = 0;
  function sweep(v: number) {
    sweepAt = v;
    const a = Math.min(v, 0.9999) * Math.PI * 2, r = 21;
    $('#sweep').setAttribute('d', v <= 0 ? '' : `M0 ${-r}A${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`);
  }
  function shutter() {
    if (job) return;
    if (stage.playing) { stage.freeze(); app.param = null; } else stage.release();
    faceplate();
    chooseScale();
    sync();
    judgeSoon(700);
  }
  function faceplate() {
    const live = stage.playing;
    body.classList.toggle('frozen', !live);
    $('#shutter').setAttribute('aria-label', live ? 'Capture the moment' : 'Let it move again');
    $('#shutter').title = live ? 'Capture the moment (Space)' : 'Let it move again (Space)';
    $('#glyph').setAttribute('d', live ? '' : 'M-4.5 -7L8 0L-4.5 7z');
  }
  $('#shutter').addEventListener('click', shutter);

  stage.onFrame = () => {
    const L = store.def.loop, ph = wrap(stage.phase, 1);
    $('#gear').setAttribute('transform', `rotate(${(-ph * 360).toFixed(2)})`);
    if (!stage.playing) $('#stamp').textContent = `${(ph * L).toFixed(2)} s`;
    if (!stage.playing && !job && sweepAt !== ph) sweep(ph);
    else if (stage.playing && sweepAt && !job) sweep(0);
    dial.draw();
  };

  /* ---------- Hands on the picture ---------- */

  const touches = new Map<string | number, { x: number; y: number }>();
  let gesture: null | { mode: 'turn' | 'place' | 'shape'; rect: Rect; shape: Shape; x0: number; a0: number; sx: number; x: number; y: number; moved: number; t: number; vel: number; dist: number; ang: number; before: Record<string, number> } = null;
  let lastTap = 0;
  const rectAt = (x: number, y: number): { rect: Rect; shape: Shape } => {
    if (stage.pair) {
      const b = stage.pair.b;
      const inB = x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
      const r = inB ? b : stage.pair.a;
      return { rect: r, shape: inB ? 'tall' : 'wide' };
    }
    return { rect: stage.layout, shape: shapeOf(stage.layout.w / stage.layout.h) };
  };
  const bearing = (x: number, y: number) => Math.atan2(x - stage.layout.cx, stage.layout.cy - y);
  const pinch = () => { const [a, b] = [...touches.values()]; return { dist: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  art.addEventListener('contextmenu', (e) => e.preventDefault());
  art.addEventListener('pointerdown', (e) => {
    if (app.zen) { zen(false); return; }
    if (job) return;
    art.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    wake(); hush();
    const at = rectAt(e.clientX, e.clientY);
    if (stage.pair && pairFocus !== at.shape) { pairFocus = at.shape; sync(); judgeSoon(); }
    if (touches.size === 2) {
      if (gesture?.mode === 'turn') { stage.dragging = false; stage.settle(); }
      const p = pinch();
      gesture = { mode: 'place', ...at, x0: 0, a0: 0, sx: 0, x: p.x, y: p.y, moved: 99, t: e.timeStamp, vel: 0, dist: p.dist, ang: p.ang, before: {} };
      return;
    }
    if (touches.size > 2) return;
    const shaping = e.shiftKey || e.button === 2 || (app.mode === 'create' && app.drag === 'shape');
    const mode = shaping ? 'shape' : app.mode === 'explore' ? 'turn' : 'place';
    gesture = { mode, ...at, x0: stage.x, a0: bearing(e.clientX, e.clientY), sx: e.clientX, x: e.clientX, y: e.clientY, moved: 0, t: e.timeStamp, vel: 0, dist: 0, ang: 0, before: { ...store.current.params } };
  });
  art.addEventListener('pointermove', (e) => {
    if (app.zen) return;
    wake();
    const g = gesture;
    if (!g || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const f = store.current.framing[g.shape];
    const unit = 2 / Math.min(g.rect.w, g.rect.h);
    if (touches.size >= 2) {
      const p = pinch();
      f.zoom = clamp(f.zoom * (p.dist / g.dist), 0.4, 3.2);
      f.turn -= Math.atan2(Math.sin(p.ang - g.ang), Math.cos(p.ang - g.ang));
      f.x = clamp(f.x + (p.x - g.x) * unit, -3, 3); f.y = clamp(f.y - (p.y - g.y) * unit, -3, 3);
      Object.assign(g, p);
      store.touch();
      return;
    }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.moved += Math.abs(dx) + Math.abs(dy);
    if (g.mode === 'turn') {
      if (g.moved < 6 && !stage.dragging) return;
      stage.dragging = true;
      const x = g.x0 - (bearing(e.clientX, e.clientY) - g.a0) / stage.slot;
      const dt = Math.max(1, e.timeStamp - g.t);
      g.vel = g.vel * 0.7 + ((x - stage.x) / dt) * 300;
      stage.x = x; g.t = e.timeStamp;
      stage.poke();
    } else if (g.mode === 'place') {
      f.x = clamp(f.x + dx * unit, -3, 3); f.y = clamp(f.y - dy * unit, -3, 3);
      store.touch();
    } else {
      const [gx, gy] = store.def.grab;
      for (const [id, d, len] of [[gx, dx, g.rect.w], [gy, -dy, g.rect.h]] as const) {
        const p = store.def.params.find((q) => q.id === id);
        if (!p) continue;
        let v = store.current.params[p.id] + (d / len) * (p.max - p.min);
        if (p.id === 'light') v = Math.atan2(Math.sin(v), Math.cos(v)); // an angle has no end stop
        store.current.params[p.id] = clamp(v, p.min, p.max);
      }
      store.touch();
    }
    g.x = e.clientX; g.y = e.clientY;
  });
  const lift = (e: PointerEvent) => {
    if (!touches.delete(e.pointerId)) return;
    const g = gesture;
    if (!g) return;
    if (touches.size) { const [p] = touches.values(); g.x = p.x; g.y = p.y; g.mode = 'place'; return; }
    gesture = null;
    if (g.mode === 'turn' && stage.dragging) {
      stage.dragging = false;
      const from = Math.round(g.x0), d = stage.x - from;
      const flick = Math.abs(g.vel) > 0.12 && e.timeStamp - g.t < 80;
      // High on the picture a long swipe is a small angle, so distance across the screen counts too.
      const far = Math.abs(d) > 0.3 || Math.abs(e.clientX - g.sx) > innerWidth * 0.22;
      stage.target = from + (far || flick ? Math.sign(far ? d : g.vel) * Math.max(1, Math.round(Math.abs(d))) : 0);
      stage.settle();
    } else if (g.moved < 6) {
      // Double tap stops or starts time, wherever you are.
      if (e.timeStamp - lastTap < 320) { shutter(); lastTap = 0; } else lastTap = e.timeStamp;
    } else { store.commit(); judgeSoon(); }
  };
  art.addEventListener('pointerup', lift);
  art.addEventListener('pointercancel', lift);
  let wheelAcc = 0, wheelAt = 0;
  art.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (app.zen || job) return;
    wake(); hush();
    const at = rectAt(e.clientX, e.clientY);
    if (app.mode === 'explore' && !e.ctrlKey) {
      if (e.timeStamp - wheelAt > 260) wheelAcc = 0;
      wheelAt = e.timeStamp;
      wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(wheelAcc) > 60 && !stage.turning) { stage.turn(Math.sign(wheelAcc)); wheelAcc = 0; }
      return;
    }
    const f = store.current.framing[at.shape];
    f.zoom = clamp(f.zoom * Math.exp(-e.deltaY * 0.0016), 0.4, 3.2);
    store.touch(); settleWheel();
  }, { passive: false });
  let wheelEnd = 0;
  const settleWheel = () => { clearTimeout(wheelEnd); wheelEnd = window.setTimeout(() => { store.commit(); judgeSoon(0); }, 300); };

  /* ---------- Tools ---------- */

  let toastT = 0;
  function say(msg: string) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('show'), 3200); }
  function afterJump(done: boolean) {
    if (!done) return;
    const i = indexOf(store.current.art);
    if (i !== wrap(Math.round(stage.target))) stage.goTo(i);
    paintRoom(); title(false); build(); chooseScale(); judgeSoon(400);
  }
  const tools = {
    undo: () => afterJump(store.undo()), redo: () => afterJump(store.redo()),
    shuffle: async () => {
      if (job) return;
      const b = $('#t-shuffle svg');
      if (!stage.reduced) gsap.fromTo(b, { rotate: 0 }, { rotate: 180, duration: 0.6, ease: 'expo.out', clearProps: 'all' });
      sound.detent();
      // Roll a few, look at each, keep the first that is neither flat nor blown out.
      let pick = randomise(store.current);
      const l = stage.layout;
      for (let i = 0; i < 5; i++) {
        const px = await engine.sample(lookOf(pick, l.w / l.h), stage.phase, l.w, l.h, [0.2, 0.2, 0]);
        const s = stats(px, 0, 1, 0, 1);
        const range = Math.sqrt(s.hi) - Math.sqrt(s.lo);
        if (range > 0.16 && s.mid < 0.86) break;
        pick = randomise(store.current);
      }
      blend(pick);
    },
    keep: () => { const added = store.toggleFavourite(); if (added && !stage.reduced) gsap.fromTo('#t-keep svg', { y: -9 }, { y: 0, duration: 0.6, ease: 'bounce.out', clearProps: 'all' }); sound.detent(); say(added ? 'Kept. Find it under the title in Explore.' : 'Removed from kept'); title(false); if (app.mode === 'kept') build(); },
    link: async () => {
      if ((window as any).claude?.use) { say('This preview cannot carry a link. Keep the piece with the bookmark instead.'); return; }
      const url = `${location.origin}${location.pathname}#w=${encodeDoc(store.current, stage.playing ? undefined : wrap(stage.phase, 1))}`;
      try { await navigator.clipboard.writeText(url); say(stage.playing ? 'Link copied. It opens exactly this artwork.' : 'Link copied. It opens on exactly this frame.'); }
      catch { history.replaceState(null, '', url); say('The link is in the address bar, ready to copy.'); }
    },
    sound: () => { const on = sound.toggle(); $('#t-sound').setAttribute('aria-pressed', String(on)); say(on ? 'Sound on' : 'Sound off'); },
    hide: () => zen(true),
  };
  for (const [id, f] of Object.entries(tools)) $(`#t-${id}`).addEventListener('click', () => void f());
  $('#t-sound').setAttribute('aria-pressed', 'false');

  function zen(on: boolean) {
    app.zen = on;
    if (on && app.mode !== 'explore') { go('explore'); }
    body.classList.toggle('zen', on);
    lower(on ? 0 : 1);
    if (on) { hush(); }
    else wake();
  }
  const lower = (v: number) => gsap.to(dial.rise, { v, duration: stage.reduced ? 0 : 0.8, ease: v ? 'expo.out' : 'power3.inOut', overwrite: true, onUpdate: () => dial.draw() });

  addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement;
    if (el.matches?.('input[type=number]')) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); tools[e.shiftKey ? 'redo' : 'undo'](); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (app.zen) { if (k === 'h' || k === 'escape') zen(false); else if (k === ' ') { e.preventDefault(); shutter(); } return; }
    if (k === 'escape') { if (job) job.abort(); else if (app.mode !== 'explore') go('explore'); return; }
    if (k === ' ' && !el.matches?.('button, input')) { e.preventDefault(); shutter(); return; }
    if (el.matches?.('input')) return;
    const act: Record<string, () => void> = {
      r: () => void tools.shuffle(), f: tools.keep, l: () => void tools.link(), m: tools.sound, h: tools.hide,
      '1': () => go('explore'), '2': () => go('create'), '3': () => go('frame'), '4': () => go('export'),
      arrowright: () => { hush(); stage.turn(1); }, arrowleft: () => { hush(); stage.turn(-1); },
    };
    if (act[k]) { act[k](); wake(); }
  });

  /* ---------- Getting out of the way ---------- */

  let idleT = 0;
  function wake() {
    if (app.zen) return;
    stage.poke();
    if (body.classList.contains('idle')) { body.classList.remove('idle'); lower(1); }
    clearTimeout(idleT);
    idleT = window.setTimeout(() => {
      if (app.mode !== 'explore' || !stage.playing || gesture || document.activeElement?.matches(':focus-visible')) return;
      body.classList.add('idle');
      lower(0.62);
    }, 7000);
  }
  addEventListener('pointermove', wake, { passive: true });
  addEventListener('keydown', wake);
  const hush = () => $('#hint').classList.remove('show');

  store.on(() => sync());
  addEventListener('resize', () => { stage.resize(); relayout(false); chooseScale(); dial.draw(true); judgeSoon(); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => { stage.reduced = e.matches; });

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
  lower(1);
  gsap.fromTo(['#top', '#hub'], { opacity: 0 }, { opacity: 1, duration: 0.8, delay: 0.5, clearProps: 'opacity' });
  $('#hint').textContent = matchMedia('(pointer: coarse)').matches ? 'Swipe anywhere to turn' : 'Drag anywhere to turn';
  if (!incoming) setTimeout(() => { if (Math.round(stage.x) === indexOf(store.current.art) && !stage.turning && app.mode === 'explore') $('#hint').classList.add('show'); }, 2200);
  setTimeout(hush, 8000);
  judgeSoon(150);
  wake();
  (window as any).__wallshader = { stage, store, engine, app, go };
}

void boot();
