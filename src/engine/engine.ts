import {
  LinearSRGBColorSpace,
  NearestFilter,
  NodeMaterial,
  NoToneMapping,
  QuadMesh,
  RenderTarget,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  abs,
  clamp,
  cos,
  exp,
  float,
  floor,
  length,
  max,
  min,
  mix,
  mod,
  pow,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  type N,
} from './tsl';
import { hash21, linearToSrgb, luma } from './lib';
import { makeTarget, Piece, type View } from './piece';
import type { ArtDef, Look } from './types';

/** `l` is the radius of the two left-hand corners, where it differs from the right: a folding phone is square along its hinge. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  l?: number;
}

/** Grain plus sub-LSB dither, applied once at final resolution so gradients never band. */
const develop = (lin: N, pixel: N, grain: N, cell: N): N => {
  const srgb = linearToSrgb(lin).toVar();
  const g1 = hash21(floor(pixel.div(cell)).add(3.7));
  const g2 = hash21(floor(pixel.div(cell)).add(vec2(41.3, 17.9)));
  const l = luma(srgb);
  const weight = smoothstep(0, 0.25, l)
    .mul(float(1).sub(smoothstep(0.7, 1.05, l).mul(0.6)))
    .add(0.12);
  srgb.addAssign(g1.add(g2).sub(1).mul(grain).mul(0.12).mul(weight));
  const d1 = hash21(pixel.add(0.5)),
    d2 = hash21(pixel.add(vec2(113.5, 71.5)));
  return clamp(srgb.add(d1.add(d2).sub(1).div(255)), 0, 1);
};

/** How dark the shadow of the circle is where it touches the edge. */
const SHADE = 0.82;
/** How wide the edge is where one look melts into another, as a share of the whole picture. */
const SOFT = 1.3;

export class Engine {
  renderer!: WebGPURenderer;
  backend: 'WebGPU' | 'WebGL 2' = 'WebGPU';
  readonly pieces = new Map<string, Piece>();
  /** The live pictures the screen can hold: a pair of formats, or two pieces mid-turn, and after them what a pair is changing into. */
  readonly live = [makeTarget(4, 4), makeTarget(4, 4), makeTarget(4, 4), makeTarget(4, 4)];
  private screen!: { quad: QuadMesh; u: any; tex: N[] };
  private dev!: { quad: QuadMesh; u: any; tex: N };
  private probe = makeTarget(64, 64);
  private probe8 = Engine.bytes(64, 64);

  static bytes(w: number, h: number) {
    return new RenderTarget(w, h, {
      type: UnsignedByteType,
      format: RGBAFormat,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthBuffer: false,
    });
  }

  constructor(
    readonly canvas: HTMLCanvasElement,
    private defs: ArtDef[],
  ) {}

  async init(forceWebGL = false) {
    const make = async (gl: boolean) => {
      const r = new WebGPURenderer({
        canvas: this.canvas,
        antialias: false,
        alpha: false,
        forceWebGL: gl,
        powerPreference: 'high-performance',
      });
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
  draw(
    slot: 0 | 1 | 2 | 3,
    look: Look,
    phase: number,
    w: number,
    h: number,
    view: View,
    zone: [number, number, number],
  ) {
    const t = view.tile ?? { x: 0, y: 0, w: 1, h: 1 };
    this.screen.u.over[slot].value.set(t.x, t.y, t.w, t.h);
    const rt = this.live[slot];
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    this.piece(look.art).render(this.renderer, rt, look, phase, view, zone);
  }

  private buildScreen() {
    const u = {
      res: uniform(new Vector2(1, 1)),
      ra: uniform(new Vector4()),
      rb: uniform(new Vector4()),
      /** Corner radii, left then right, of A and then B. */
      corner: uniform(new Vector4()),
      /** 1 when slot B is a second rectangle, 0 when it is the neighbour on the dial. */
      pair: uniform(0),
      fadeB: uniform(1),
      /** The screen being previewed, its corners, and how grey the picture goes around it. */
      rf: uniform(new Vector4()),
      cornerF: uniform(new Vector2()),
      dim: uniform(0),
      /** While one device becomes another: how far A stands out, how far the picture around it has given way to the ground, and the gap round B. */
      lit: uniform(1),
      fadeA: uniform(1),
      bare: uniform(0),
      gap: uniform(1),
      ground: uniform(new Vector3()),
      grain: uniform(new Vector2()),
      cell: uniform(1),
      centre: uniform(new Vector2()),
      /** 1 while the picture changes, 0 at rest. */
      open: uniform(0),
      /** The circle the next picture comes in through: its radius, and how far its shadow reaches over the last picture. */
      edge: uniform(0),
      shadow: uniform(1),
      /** How far A and B are turned about the dial, and how much larger B still is. */
      turn: uniform(new Vector2()),
      swell: uniform(1),
      /** A ripple running out from the dial: its radius and its strength. */
      ripple: uniform(new Vector2()),
      flash: uniform(0),
      /** One look of an artwork melting into another: how far it has come, and the band around the dial it spreads over. */
      melt: uniform(0),
      band: uniform(new Vector2(0, 1)),
      /** 1 when it closes back in on the dial, as an undo does. */
      inward: uniform(0),
      px: uniform(1),
      /** Region each live picture covers, so a turning picture can carry real image past its own edge. */
      over: this.live.map(() => uniform(new Vector4(0, 0, 1, 1))),
    };
    const [ta, tb, tc, td] = this.live.map((t) => texture(t.texture));
    const mirror = (t: N) => float(1).sub(abs(mod(t, 2).sub(1)));
    const box = (px: N, r: N, sides: N) => {
      const c = r.xy.add(r.zw.mul(0.5));
      const rad = mix(sides.x, sides.y, step(c.x, px.x));
      const q = abs(px.sub(c)).sub(r.zw.mul(0.5)).add(rad);
      return length(max(q, 0))
        .add(min(max(q.x, q.y), 0))
        .sub(rad);
    };
    const mat = new NodeMaterial();
    mat.depthTest = mat.depthWrite = false;
    mat.fragmentNode = Fn(() => {
      const t = uv();
      const px = t.mul(u.res).toVar(); // quad uv runs top-down

      const d = px.sub(u.centre).toVar();
      const r = length(d).toVar();
      const out = d.div(max(r, 1)).toVar();
      const turned = (v: N, a: N) => {
        const c = cos(a),
          n = sin(a);
        return vec2(v.x.mul(c).sub(v.y.mul(n)), v.x.mul(n).add(v.y.mul(c)));
      };
      const at = (o: N, src: N, rect: N = u.ra) => {
        const m = src.sub(rect.xy).div(rect.zw).sub(o.xy).div(o.zw);
        return vec2(mirror(m.x), mirror(m.y));
      };

      const wave = r.sub(u.ripple.x).div(u.px.mul(70)).toVar();
      const swell = exp(wave.mul(wave).negate()).mul(u.ripple.y).toVar();
      const stir = swell.mul(wave).mul(u.px.mul(26)).toVar();
      const from = d.sub(out.mul(stir)).toVar();
      const ca = ta.sample(at(u.over[0], u.centre.add(turned(from, u.turn.x)))).rgb;
      const within = u.centre.add(turned(from.div(u.swell), u.turn.y)).toVar();
      // In a pair, B is the other screen, and what each screen changes into has a picture of its own.
      const cb = mix(tb.sample(at(u.over[1], within)).rgb, tc.sample(at(u.over[2], within)).rgb, u.pair);

      // A circle about the dial's own centre, with the next picture inside it. Its edge is crisp, one pixel wide, and it drops a soft shadow on the
      // last picture outside it: darkest at the edge, and nothing at the end of its reach.
      const ahead = r.sub(u.edge).toVar();
      const useB = clamp(float(0.5).sub(ahead), 0, 1).mul(u.open).toVar();
      const reach = clamp(ahead.div(u.shadow), 0, 1);
      const shade = pow(reach.mul(reach).oneMinus(), 3).mul(SHADE).mul(u.open);
      const col = mix(ca.mul(shade.oneMinus()), cb, useB).toVar();
      // B spreads over A from the dial, with an edge nearly as wide as the picture, so nothing cuts and nothing sweeps past.
      const place = clamp(r.sub(u.band.x).div(u.band.y), 0, 1);
      const late = mix(place, place.oneMinus(), u.inward);
      const melted = smoothstep(
        0,
        1,
        u.melt
          .mul(1 + SOFT)
          .sub(late)
          .div(SOFT),
      ).toVar();
      col.assign(mix(col, cb, melted));
      col.addAssign(swell.mul(col.mul(0.5).add(0.02)));
      col.addAssign(u.flash.mul(col.mul(0.9).add(0.03)));

      const da = box(px, u.ra, u.corner.xy);
      const inA = clamp(float(0.5).sub(da), 0, 1);
      const pa = develop(col, px, mix(u.grain.x, u.grain.y, max(useB, melted)), u.cell).toVar();
      const beside = clamp(box(px, u.rf, u.cornerF).add(0.5), 0, 1).toVar();
      const around = max(beside, u.lit.oneMinus()).mul(u.dim);
      pa.assign(
        mix(
          pa,
          vec3(
            luma(pa)
              .mul(0.3)
              .add(8 / 255),
          ),
          around,
        ),
      );
      // Second format of a matching pair, laid over the first.
      const qb = px.sub(u.rb.xy).div(u.rb.zw);
      const other = mix(
        tb.sample(clamp(qb, 0, 1)).rgb.mul(shade.oneMinus()),
        td.sample(at(u.over[3], within, u.rb)).rgb,
        useB,
      );
      const pb = develop(other, px, u.grain.y, u.cell);
      const db = box(px, u.rb, u.corner.zw);
      const inB = clamp(float(0.5).sub(db), 0, 1).mul(u.pair).mul(u.fadeB);
      const gutter = clamp(float(0.5).sub(db.sub(u.px.mul(9))), 0, 1)
        .mul(u.pair)
        .mul(u.fadeB)
        .mul(u.gap);
      const g = u.ground.add(hash21(px).sub(0.5).div(255));
      const page = mix(g, pa, inA.mul(u.fadeA).mul(beside.mul(u.bare).oneMinus()));
      return vec4(mix(mix(page, g, gutter), pb, inB), 1);
    })();
    this.screen = { quad: new QuadMesh(mat), u, tex: [ta, tb, tc, td] };
  }

  /** Compose the live pictures onto the page. All lengths in CSS pixels. */
  present(o: {
    a: Rect;
    b?: Rect;
    fadeB?: number;
    ground: [number, number, number];
    grain: [number, number];
    centre: [number, number];
    flash: number;
    focus?: Rect;
    dim?: number;
    /** While one device becomes another: how far A stands out from the picture, or from the ground, and how far that picture has gone. */
    lit?: number;
    fadeA?: number;
    bare?: number;
    gap?: number;
    /** While the picture changes: the circle B is seen through, how far its shadow reaches, how far A and B are turned, and the size of B. */
    change?: {
      r: number;
      shadow: number;
      turn: [a: number, b: number];
      swell: number;
    };
    ripple?: { r: number; v: number };
    /** One look melting into another, from A to B: how far, between which distances from the centre, and which way. */
    melt?: { v: number; near: number; far: number; inward: boolean };
  }) {
    const { u, tex } = this.screen;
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
    u.lit.value = o.lit ?? 1;
    u.fadeA.value = o.fadeA ?? 1;
    u.bare.value = o.bare ?? 0;
    u.gap.value = o.gap ?? 1;
    if (o.focus) {
      put(u.rf, o.focus);
      u.cornerF.value.set((o.focus.l ?? o.focus.r) * dpr, o.focus.r * dpr);
    }
    u.ground.value.set(...o.ground);
    u.grain.value.set(...o.grain);
    u.cell.value = Math.max(1, dpr * 0.75);
    u.centre.value.set(o.centre[0] * dpr, o.centre[1] * dpr);
    u.open.value = o.change ? 1 : 0;
    u.edge.value = (o.change?.r ?? 0) * dpr;
    u.shadow.value = (o.change?.shadow ?? 1) * dpr;
    u.turn.value.set(...(o.change?.turn ?? [0, 0]));
    u.swell.value = o.change?.swell ?? 1;
    u.ripple.value.set((o.ripple?.r ?? 0) * dpr, o.ripple?.v ?? 0);
    u.flash.value = o.flash;
    u.melt.value = o.melt?.v ?? 0;
    u.band.value.set((o.melt?.near ?? 0) * dpr, Math.max(1, (o.melt?.far ?? 1) - (o.melt?.near ?? 0)) * dpr);
    u.inward.value = o.melt?.inward ? 1 : 0;
    tex.forEach((t, i) => (t.value = this.live[i].texture));
    this.renderer.setRenderTarget(null);
    this.screen.quad.render(this.renderer);
  }

  private buildDevelop() {
    const u = {
      off: uniform(new Vector2()),
      size: uniform(new Vector2(1, 1)),
      grain: uniform(0),
      cell: uniform(1),
      ss: uniform(1),
    };
    const tex = texture(this.live[0].texture);
    const mat = new NodeMaterial();
    mat.depthTest = mat.depthWrite = false;
    mat.fragmentNode = Fn(() => {
      const t = uv();
      const px = floor(t.mul(u.size)).add(u.off);
      const o = float(0.25).div(u.size);
      const four = tex
        .sample(t.add(o))
        .rgb.add(tex.sample(t.sub(o)).rgb)
        .add(tex.sample(t.add(o.mul(vec2(1, -1)))).rgb)
        .add(tex.sample(t.add(o.mul(vec2(-1, 1)))).rgb)
        .mul(0.25);
      const col = select(u.ss.greaterThan(1.5), four, tex.sample(t).rgb);
      return vec4(develop(col, px, u.grain, u.cell), 1);
    })();
    this.dev = { quad: new QuadMesh(mat), u, tex };
  }

  /**
   * Render an exact region to bytes, independent of the window. `ss` supersamples 2x per axis.
   * Rows come back top-down on both backends.
   */
  async readRegion(
    look: Look,
    phase: number,
    full: { w: number; h: number },
    region: { x: number; y: number; w: number; h: number },
    ss: 1 | 2,
    zone: [number, number, number],
    pool?: { hdr?: RenderTarget; ldr?: RenderTarget; nominal?: number },
  ): Promise<Uint8Array> {
    const { w, h } = region;
    const hdr = pool?.hdr ?? makeTarget(w * ss, h * ss);
    const ldr = pool?.ldr ?? Engine.bytes(w, h);
    if (hdr.width !== w * ss || hdr.height !== h * ss) hdr.setSize(w * ss, h * ss);
    if (ldr.width !== w || ldr.height !== h) ldr.setSize(w, h);
    this.piece(look.art).render(
      this.renderer,
      hdr,
      look,
      phase,
      {
        width: full.w,
        height: full.h,
        tile: { x: region.x / full.w, y: region.y / full.h, w: w / full.w, h: h / full.h },
        lattice: pool?.nominal ? { w: pool.nominal / full.w, h: pool.nominal / full.h } : undefined,
      },
      zone,
    );
    this.develop(hdr, ldr, look.grain, region, full, ss);
    const raw = (await this.renderer.readRenderTargetPixelsAsync(ldr, 0, 0, w, h)) as Uint8Array;
    const out = this.unpack(raw, w, h);
    if (!pool) {
      hdr.dispose();
      ldr.dispose();
    }
    return out;
  }

  develop(
    from: RenderTarget,
    to: RenderTarget | null,
    grain: number,
    region: { x: number; y: number; w: number; h: number },
    full: { w: number; h: number },
    ss: number,
  ) {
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
    this.probe.dispose();
    this.probe8.dispose();
    this.renderer.dispose();
  }
}
