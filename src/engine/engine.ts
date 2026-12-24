import {
  LinearSRGBColorSpace, NearestFilter, NodeMaterial, NoToneMapping, QuadMesh, RenderTarget, RGBAFormat,
  UnsignedByteType, Vector2, Vector3, Vector4, WebGPURenderer,
} from 'three/webgpu';
import {
  Fn, If, abs, atan, clamp, cos, exp, float, floor, length, max, min, mix, mod, select, sin, smoothstep, step,
  texture, uniform, uniformArray, uv, vec2, vec3, vec4, type N,
} from './tsl';
import { hash21, linearToSrgb, luma } from './lib';
import { makeTarget, Piece, type View } from './piece';
import type { ArtDef, Look } from './types';

/** How many circles rise from the dial while the picture changes. They cut it in rings. */
export const RINGS = 3;
/** Which of them the next picture is seen through. The ones before it cut the last picture, the ones after it the next. */
export const OPENS = 1;

/** `l` is the radius of the two left-hand corners, where it differs from the right: a folding phone is square along its hinge. */
export interface Rect { x: number; y: number; w: number; h: number; r: number; l?: number }

/** Grain plus sub-LSB dither, applied once at final resolution so gradients never band. */
const develop = (lin: N, pixel: N, grain: N, cell: N): N => {
  const srgb = linearToSrgb(lin).toVar();
  const g1 = hash21(floor(pixel.div(cell)).add(3.7));
  const g2 = hash21(floor(pixel.div(cell)).add(vec2(41.3, 17.9)));
  const l = luma(srgb);
  const weight = smoothstep(0, 0.25, l).mul(float(1).sub(smoothstep(0.7, 1.05, l).mul(0.6))).add(0.12);
  srgb.addAssign(g1.add(g2).sub(1).mul(grain).mul(0.12).mul(weight));
  const d1 = hash21(pixel.add(0.5)), d2 = hash21(pixel.add(vec2(113.5, 71.5)));
  return clamp(srgb.add(d1.add(d2).sub(1).div(255)), 0, 1);
};

export class Engine {
  renderer!: WebGPURenderer;
  backend: 'WebGPU' | 'WebGL 2' = 'WebGPU';
  readonly pieces = new Map<string, Piece>();
  /** The two live pictures the screen can hold: a pair of formats, or two pieces mid-turn. */
  readonly live = [makeTarget(4, 4), makeTarget(4, 4)];
  private screen!: { quad: QuadMesh; u: any; tex: [N, N]; rings: N; lights: N };
  private dev!: { quad: QuadMesh; u: any; tex: N };
  private probe = makeTarget(64, 64);
  private probe8 = Engine.bytes(64, 64);

  static bytes(w: number, h: number) {
    return new RenderTarget(w, h, {
      type: UnsignedByteType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false,
    });
  }

  constructor(readonly canvas: HTMLCanvasElement, private defs: ArtDef[]) {}

  async init(forceWebGL = false) {
    const make = async (gl: boolean) => {
      const r = new WebGPURenderer({ canvas: this.canvas, antialias: false, alpha: false, forceWebGL: gl, powerPreference: 'high-performance' });
      r.outputColorSpace = LinearSRGBColorSpace; // colour is encoded by hand in `develop`
      r.toneMapping = NoToneMapping;
      await r.init();
      return r;
    };
    this.renderer = await make(forceWebGL);
    this.backend = (this.renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
    this.buildScreen();
    this.buildDevelop();
  }

  piece(id: string): Piece {
    let p = this.pieces.get(id);
    if (!p) {
      const def = this.defs.find((d) => d.id === id);
      if (!def) throw new Error(`Unknown piece: ${id}`);
      p = new Piece(def);
      this.pieces.set(id, p);
    }
    return p;
  }

  size(cssW: number, cssH: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(cssW, cssH, false);
  }

  /** Draw one picture into a live slot at the given pixel size. */
  draw(slot: 0 | 1, look: Look, phase: number, w: number, h: number, view: View, zone: [number, number, number]) {
    const t = view.tile ?? { x: 0, y: 0, w: 1, h: 1 };
    this.screen.u.over[slot].value.set(t.x, t.y, t.w, t.h);
    const rt = this.live[slot];
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    this.piece(look.art).render(this.renderer, rt, look, phase, view, zone);
  }

  private buildScreen() {
    const u = {
      res: uniform(new Vector2(1, 1)),
      ra: uniform(new Vector4()), rb: uniform(new Vector4()),
      /** Corner radii, left then right, of A and then B. */
      corner: uniform(new Vector4()),
      /** 1 when slot B is a second rectangle, 0 when it is the neighbour on the dial. */
      pair: uniform(0),
      fadeB: uniform(1),
      /** The screen being previewed, its corners, and how grey the picture goes around it. */
      rf: uniform(new Vector4()),
      cornerF: uniform(new Vector2()),
      dim: uniform(0),
      ground: uniform(new Vector3()),
      grain: uniform(new Vector2()),
      cell: uniform(1),
      centre: uniform(new Vector2()),
      /** How wide the bent glass inside the edge of the opening is. */
      lens: uniform(1),
      /** The waves along the circles: how many of each of two kinds go all the way round, and how far they have run. */
      sway: uniform(new Vector3(1, 1, 0)),
      /** 1 while the circles rise, 0 at rest; and how much larger B still is. */
      cut: uniform(0),
      swell: uniform(1),
      /** 0 at rest, above 0 while the circle is on the picture: how strongly its rim bends, lights and shades. */
      open: uniform(0),
      /** A ripple running out from the dial: its radius and its strength. */
      ripple: uniform(new Vector2()),
      flash: uniform(0),
      px: uniform(1),
      /** Region each live picture covers, so a turning picture can carry real image past its own edge. */
      over: [uniform(new Vector4(0, 0, 1, 1)), uniform(new Vector4(0, 0, 1, 1))],
    };
    /** Above the first circle and then under each: how far A and B are turned, the radius of the circle over it, and how high the waves on it are. */
    const rings = uniformArray(Array.from({ length: RINGS + 1 }, () => new Vector4()), 'vec4');
    /** How much light reaches each of them, from 0 to 1. */
    const lights = uniformArray(Array.from({ length: RINGS + 1 }, () => 1), 'float');
    const ta = texture(this.live[0].texture), tb = texture(this.live[1].texture);
    const mirror = (t: N) => float(1).sub(abs(mod(t, 2).sub(1)));
    const box = (px: N, r: N, sides: N) => {
      const c = r.xy.add(r.zw.mul(0.5));
      const rad = mix(sides.x, sides.y, step(c.x, px.x));
      const q = abs(px.sub(c)).sub(r.zw.mul(0.5)).add(rad);
      return length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(rad);
    };
    const mat = new NodeMaterial();
    mat.depthTest = mat.depthWrite = false;
    mat.fragmentNode = Fn(() => {
      const t = uv();
      const px = t.mul(u.res).toVar(); // quad uv runs top-down

      // One circle about the dial's own centre. The next picture lies inside it, the last one outside.
      const d = px.sub(u.centre).toVar();
      const r = length(d).toVar();
      const out = d.div(max(r, 1)).toVar();
      const w = u.lens;
      const turned = (v: N, a: N) => { const c = cos(a), n = sin(a); return vec2(v.x.mul(c).sub(v.y.mul(n)), v.x.mul(n).add(v.y.mul(c))); };
      const at = (o: N, src: N) => { const m = src.sub(u.ra.xy).div(u.ra.zw).sub(o.xy).div(o.zw); return vec2(mirror(m.x), mirror(m.y)); };

      // Circles rise from the dial one after another and cut both pictures into rings, and every ring has its own angle. A ring is whole
      // all the way round, so the only edges are circles: there is never a straight cut between one picture and the next.
      const ringOf = (k: N) => rings.element(clamp(k, 0, RINGS).toInt());
      const i = float(0).toVar(), dIn = float(1e5).toVar(), dOut = float(1e5).toVar(), e = float(1e5).toVar();
      If(u.cut.greaterThan(0), () => {
        // Two waves run along each edge in opposite directions, so it swells and sinks like the skin of a liquid and never repeats itself.
        const round = atan(d.x, d.y.negate()).toVar();
        for (let k = 1; k <= RINGS; k++) {
          const c = rings.element(k);
          const wave = sin(round.mul(u.sway.x).add(u.sway.z).add(k * 2.1)).mul(0.62).add(sin(round.mul(u.sway.y).sub(u.sway.z.mul(1.3)).add(k * 3.7)).mul(0.38));
          const off = r.sub(c.z).sub(wave.mul(c.w)).toVar();
          i.addAssign(step(off, 0));
          dIn.assign(min(dIn, select(off.greaterThan(0), off, 1e5)));
          dOut.assign(min(dOut, select(off.greaterThan(0), 1e5, off.negate())));
          if (k === OPENS + 1) e.assign(off);
        }
      });
      const own = ringOf(i).xy.mul(u.cut).toVar();
      const inner = step(dIn, dOut).toVar();
      const next = mix(ringOf(i.sub(1)).xy, ringOf(i.add(1)).xy, inner).toVar();
      const lightOf = (k: N) => lights.element(clamp(k, 0, RINGS).toInt());

      // The rim bends light like the edge of a lens, a little more for blue than for red, and leans on the picture outside it.
      const rim = clamp(e.div(w).add(1), 0, 1).mul(step(e, 0)).toVar();
      const bend = rim.mul(rim).mul(rim).mul(w).mul(0.33).mul(u.open).toVar();
      const push = exp(max(e, 0).div(w.mul(0.8)).negate()).mul(w).mul(0.3).mul(step(0, e)).toVar();
      const wave = r.sub(u.ripple.x).div(u.px.mul(70)).toVar();
      const swell = exp(wave.mul(wave).negate()).mul(u.ripple.y).toVar();
      const stir = swell.mul(wave).mul(u.px.mul(26)).toVar();
      const fromA = d.sub(out.mul(push.mul(u.open).add(stir))).toVar();
      const fromB = (k: number) => d.sub(out.mul(bend.mul(k).add(stir))).div(u.swell);
      const seenA = (a: N) => ta.sample(at(u.over[0], u.centre.add(turned(fromA, a)))).rgb;
      const seenB = (k: number, a: N) => tb.sample(at(u.over[1], u.centre.add(turned(fromB(k), a)))).rgb;
      const ca = seenA(own.x).toVar();
      const cb = vec3(seenB(0.94, own.y).r, seenB(1, own.y).g, seenB(1.06, own.y).b).toVar();
      If(u.cut.greaterThan(0), () => {
        // Each ring stands a hair above the one inside it: a lit lip, and a soft shadow below. They come and go with the circle, never in place.
        const dark = float(1).sub(float(1).sub(inner).mul(exp(dOut.div(u.px.mul(26)).negate())).mul(0.26)).mul(lightOf(i)).toVar();
        const beside = float(1).sub(inner.mul(0.26)).mul(mix(lightOf(i.sub(1)), lightOf(i.add(1)), inner)).toVar();
        const lift = mix(dOut.negate(), dIn, inner).div(u.px).sub(1.3).toVar();
        const lip = exp(lift.mul(lift).negate()).mul(0.07).toVar();
        // One pixel either side of a cut the two rings mix, so the cut is a clean curve and not a staircase.
        const half = clamp(float(0.5).sub(min(dIn, dOut).div(1.6)), 0, 0.5).toVar();
        ca.assign(mix(ca.mul(dark), seenA(next.x).mul(beside), half));
        cb.assign(mix(cb.mul(dark), seenB(1, next.y).mul(beside), half));
        for (const c of [ca, cb]) c.addAssign(lip.mul(luma(c).mul(0.9).add(0.06)));
      });
      const shade = exp(max(e, 0).div(w.mul(0.7)).negate()).mul(0.5).mul(u.open);
      ca.mulAssign(float(1).sub(shade));
      const line = exp(e.negate().max(0).div(u.px.mul(1.6)).negate()).mul(0.12).add(rim.mul(rim).mul(0.03)).mul(u.open);
      cb.addAssign(line.mul(luma(cb).mul(0.9).add(0.1)));
      const useB = clamp(float(0.5).sub(e.div(1.5)), 0, 1).mul(step(1e-5, u.open)).mul(float(1).sub(u.pair)).toVar();
      const col = mix(ca, cb, useB).toVar();
      col.addAssign(swell.mul(col.mul(0.5).add(0.02)));
      col.addAssign(u.flash.mul(col.mul(0.9).add(0.03)));

      const da = box(px, u.ra, u.corner.xy);
      const inA = clamp(float(0.5).sub(da), 0, 1);
      const pa = develop(col, px, mix(u.grain.x, u.grain.y, useB), u.cell).toVar();
      const around = clamp(box(px, u.rf, u.cornerF).add(0.5), 0, 1).mul(u.dim);
      pa.assign(mix(pa, vec3(luma(pa).mul(0.3).add(8 / 255)), around));
      // Second format of a matching pair, laid over the first.
      const qb = px.sub(u.rb.xy).div(u.rb.zw);
      const pb = develop(tb.sample(clamp(qb, 0, 1)).rgb, px, u.grain.y, u.cell);
      const db = box(px, u.rb, u.corner.zw);
      const inB = clamp(float(0.5).sub(db), 0, 1).mul(u.pair).mul(u.fadeB);
      const gutter = clamp(float(0.5).sub(db.sub(u.px.mul(9))), 0, 1).mul(u.pair).mul(u.fadeB);
      const g = u.ground.add(hash21(px).sub(0.5).div(255));
      const page = mix(g, pa, inA);
      return vec4(mix(mix(page, g, gutter), pb, inB), 1);
    })();
    this.screen = { quad: new QuadMesh(mat), u, tex: [ta, tb], rings, lights };
  }

  /** Compose the live pictures onto the page. All lengths in CSS pixels. */
  present(o: {
    a: Rect; b?: Rect; fadeB?: number; ground: [number, number, number]; grain: [number, number];
    centre: [number, number]; flash: number; focus?: Rect; dim?: number;
    /** The circle that B is seen through, while the picture is changing. */
    ring?: { w: number; swell: number; open: number };
    /** The rings both pictures are cut in, from the outside in: how far A and B are turned in each, its outer radius, how high the waves on that edge are, and its light. */
    rings?: [a: number, b: number, r: number, wave: number, light: number][];
    sway?: { long: number; short: number; run: number };
    ripple?: { r: number; v: number };
  }) {
    const { u, tex, rings, lights } = this.screen;
    const dpr = this.renderer.getPixelRatio();
    const size = this.renderer.getSize(new Vector2());
    u.res.value.set(size.x * dpr, size.y * dpr);
    u.px.value = dpr;
    const put = (v: any, r: Rect) => v.value.set(r.x * dpr, r.y * dpr, r.w * dpr, r.h * dpr);
    put(u.ra, o.a);
    put(u.rb, o.b ?? { x: -9, y: -9, w: 1, h: 1, r: 0 });
    const b = o.b?.r ?? 0;
    u.corner.value.set((o.a.l ?? o.a.r) * dpr, o.a.r * dpr, (o.b?.l ?? b) * dpr, b * dpr);
    u.pair.value = o.b ? 1 : 0;
    u.fadeB.value = o.fadeB ?? 1;
    u.dim.value = o.dim ?? 0;
    if (o.focus) { put(u.rf, o.focus); u.cornerF.value.set((o.focus.l ?? o.focus.r) * dpr, o.focus.r * dpr); }
    u.ground.value.set(...o.ground);
    u.grain.value.set(...o.grain);
    u.cell.value = Math.max(1, dpr * 0.75);
    u.centre.value.set(o.centre[0] * dpr, o.centre[1] * dpr);
    u.open.value = o.ring ? Math.max(1e-3, o.ring.open) : 0;
    u.lens.value = (o.ring?.w ?? 1) * dpr;
    if (o.sway) u.sway.value.set(o.sway.long, o.sway.short, o.sway.run);
    u.cut.value = o.rings ? 1 : 0;
    o.rings?.forEach(([a, b, r, wave, light], i) => { (rings.array[i] as Vector4).set(a, b, r * dpr, wave * dpr); lights.array[i] = light; });
    u.swell.value = o.ring?.swell ?? 1;
    u.ripple.value.set((o.ripple?.r ?? 0) * dpr, o.ripple?.v ?? 0);
    u.flash.value = o.flash;
    tex[0].value = this.live[0].texture;
    tex[1].value = this.live[1].texture;
    this.renderer.setRenderTarget(null);
    this.screen.quad.render(this.renderer);
  }

  private buildDevelop() {
    const u = { off: uniform(new Vector2()), size: uniform(new Vector2(1, 1)), grain: uniform(0), cell: uniform(1), ss: uniform(1) };
    const tex = texture(this.live[0].texture);
    const mat = new NodeMaterial();
    mat.depthTest = mat.depthWrite = false;
    mat.fragmentNode = Fn(() => {
      const t = uv();
      const px = floor(t.mul(u.size)).add(u.off);
      const o = float(0.25).div(u.size);
      const four = tex.sample(t.add(o)).rgb.add(tex.sample(t.sub(o)).rgb)
        .add(tex.sample(t.add(o.mul(vec2(1, -1)))).rgb).add(tex.sample(t.add(o.mul(vec2(-1, 1)))).rgb).mul(0.25);
      const col = select(u.ss.greaterThan(1.5), four, tex.sample(t).rgb);
      return vec4(develop(col, px, u.grain, u.cell), 1);
    })();
    this.dev = { quad: new QuadMesh(mat), u, tex };
  }

  /**
   * Render an exact region to bytes, independent of the window. `ss` supersamples 2x per axis.
   * Rows come back top-down on both backends.
   */
  async readRegion(look: Look, phase: number, full: { w: number; h: number }, region: { x: number; y: number; w: number; h: number },
    ss: 1 | 2, zone: [number, number, number], pool?: { hdr?: RenderTarget; ldr?: RenderTarget; nominal?: number }): Promise<Uint8Array> {
    const { w, h } = region;
    const hdr = pool?.hdr ?? makeTarget(w * ss, h * ss);
    const ldr = pool?.ldr ?? Engine.bytes(w, h);
    if (hdr.width !== w * ss || hdr.height !== h * ss) hdr.setSize(w * ss, h * ss);
    if (ldr.width !== w || ldr.height !== h) ldr.setSize(w, h);
    this.piece(look.art).render(this.renderer, hdr, look, phase, {
      width: full.w, height: full.h,
      tile: { x: region.x / full.w, y: region.y / full.h, w: w / full.w, h: h / full.h },
      lattice: pool?.nominal ? { w: pool.nominal / full.w, h: pool.nominal / full.h } : undefined,
    }, zone);
    this.develop(hdr, ldr, look.grain, region, full, ss);
    const raw = (await this.renderer.readRenderTargetPixelsAsync(ldr, 0, 0, w, h)) as Uint8Array;
    const out = this.unpack(raw, w, h);
    if (!pool) { hdr.dispose(); ldr.dispose(); }
    return out;
  }

  develop(from: RenderTarget, to: RenderTarget | null, grain: number, region: { x: number; y: number; w: number; h: number }, full: { w: number; h: number }, ss: number) {
    const { u, tex, quad } = this.dev;
    tex.value = from.texture;
    u.off.value.set(region.x, region.y);
    u.size.value.set(region.w, region.h);
    u.grain.value = grain;
    u.cell.value = Math.max(1, Math.min(full.w, full.h) / 1300);
    u.ss.value = ss;
    this.renderer.setRenderTarget(to);
    quad.render(this.renderer);
    this.renderer.setRenderTarget(null);
  }

  /** Remove WebGPU's 256-byte row padding and WebGL's bottom-up order. */
  private unpack(raw: Uint8Array, w: number, h: number): Uint8Array {
    const tight = w * 4;
    const gl = this.backend !== 'WebGPU';
    const stride = raw.length === tight * h ? tight : Math.ceil(tight / 256) * 256;
    if (!gl && stride === tight) return raw;
    const out = new Uint8Array(tight * h);
    for (let y = 0; y < h; y++) {
      const from = (gl ? h - 1 - y : y) * stride;
      out.set(raw.subarray(from, from + tight), y * tight);
    }
    return out;
  }

  /** Tiny render used to judge legibility and pick interface ink. Returns 64x64 RGBA, top-down, stretched to square. */
  async sample(look: Look, phase: number, w: number, h: number, zone: [number, number, number]): Promise<Uint8Array> {
    const k = 64 / Math.min(w, h);
    this.piece(look.art).render(this.renderer, this.probe, look, phase, { width: w * k, height: h * k }, zone);
    this.develop(this.probe, this.probe8, 0, { x: 0, y: 0, w: 64, h: 64 }, { w: 64, h: 64 }, 1);
    const raw = (await this.renderer.readRenderTargetPixelsAsync(this.probe8, 0, 0, 64, 64)) as Uint8Array;
    return this.unpack(raw, 64, 64);
  }

  dispose() {
    for (const p of this.pieces.values()) p.dispose();
    this.live.forEach((r) => r.dispose());
    this.probe.dispose(); this.probe8.dispose();
    this.renderer.dispose();
  }
}
