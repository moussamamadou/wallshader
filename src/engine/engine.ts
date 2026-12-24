import {
  LinearMipmapLinearFilter,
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
  If,
  abs,
  clamp,
  cos,
  exp,
  float,
  floor,
  length,
  log2,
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
  textureBicubicLevel,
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

/** A live picture that can be shown out of focus: smaller and smaller copies of it are made, but only while the picture changes. */
const softTarget = () => {
  const rt = makeTarget(4, 4);
  rt.texture.generateMipmaps = true;
  rt.texture.mipmapsAutoUpdate = false;
  rt.texture.minFilter = LinearMipmapLinearFilter;
  return rt;
};

/** How much of the reach of the circle's edge, either way from its middle, the two pictures share. */
export const BLEND = 0.42;
/** How far out of focus the pictures go there, as a share of the height of the screen. */
const BLUR = 0.07;

export class Engine {
  renderer!: WebGPURenderer;
  backend: 'WebGPU' | 'WebGL 2' = 'WebGPU';
  readonly pieces = new Map<string, Piece>();
  /** The two live pictures the screen can hold: a pair of formats, or two pieces mid-turn. */
  readonly live = [softTarget(), softTarget()];
  private screen!: { quad: QuadMesh; u: any; tex: [N, N] };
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
    slot: 0 | 1,
    look: Look,
    phase: number,
    w: number,
    h: number,
    view: View,
    zone: [number, number, number],
    soft = false,
  ) {
    const t = view.tile ?? { x: 0, y: 0, w: 1, h: 1 };
    this.screen.u.over[slot].value.set(t.x, t.y, t.w, t.h);
    const rt = this.live[slot];
    // The smaller copies are only even where the size halves cleanly. Otherwise what is out of focus shows steps along its edges.
    const whole = soft ? 64 : 1;
    w = Math.max(2, Math.round(w / whole) * whole);
    h = Math.max(2, Math.round(h / whole) * whole);
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    rt.texture.mipmapsAutoUpdate = soft;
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
      ground: uniform(new Vector3()),
      grain: uniform(new Vector2()),
      cell: uniform(1),
      centre: uniform(new Vector2()),
      /** 1 while the picture changes, 0 at rest. */
      open: uniform(0),
      /** The circle the next picture comes in through: the radius of its middle, and how far its edge fades on either side of that. */
      edge: uniform(0),
      fade: uniform(1),
      /** How far out of focus the pictures go in the middle of the edge, in pixels of A and of B. */
      blur: uniform(new Vector2()),
      /** How far A and B are turned about the dial, and how much larger B still is. */
      turn: uniform(new Vector2()),
      swell: uniform(1),
      /** A ripple running out from the dial: its radius and its strength. */
      ripple: uniform(new Vector2()),
      flash: uniform(0),
      px: uniform(1),
      /** Region each live picture covers, so a turning picture can carry real image past its own edge. */
      over: [uniform(new Vector4(0, 0, 1, 1)), uniform(new Vector4(0, 0, 1, 1))],
    };
    const ta = texture(this.live[0].texture),
      tb = texture(this.live[1].texture);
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
      const at = (o: N, src: N) => {
        const m = src.sub(u.ra.xy).div(u.ra.zw).sub(o.xy).div(o.zw);
        return vec2(mirror(m.x), mirror(m.y));
      };

      const wave = r.sub(u.ripple.x).div(u.px.mul(70)).toVar();
      const swell = exp(wave.mul(wave).negate()).mul(u.ripple.y).toVar();
      const stir = swell.mul(wave).mul(u.px.mul(26)).toVar();
      const from = d.sub(out.mul(stir)).toVar();
      const ta0 = ta.sample(at(u.over[0], u.centre.add(turned(from, u.turn.x))).toVar());
      const tb0 = tb.sample(at(u.over[1], u.centre.add(turned(from.div(u.swell), u.turn.y))).toVar());
      const ca = ta0.level(0).rgb.toVar(),
        cb = tb0.level(0).rgb.toVar();

      // A circle about the dial's own centre, with the next picture inside it and the last one outside. Its edge is one wide gradient and never
      // a line: towards the middle of it both pictures go out of focus and slightly darker, so that what mixes is their colour and
      // not their shapes.
      const x = r.sub(u.edge).div(u.fade).toVar();
      const useB = smoothstep(-BLEND, BLEND, x).oneMinus().mul(u.open).mul(float(1).sub(u.pair)).toVar();
      const deep = pow(clamp(x.mul(x).oneMinus(), 0, 1), 2)
        .mul(u.open)
        .toVar();
      If(deep.greaterThan(0.001), () => {
        const soft = log2(u.blur.mul(deep).add(1)).toVar();
        // Each is looked up only where it shows: this is the dearest part of a turn.
        If(useB.lessThan(0.999), () => {
          ca.assign(textureBicubicLevel(ta0, soft.x).rgb);
        });
        If(useB.greaterThan(0.001), () => {
          cb.assign(textureBicubicLevel(tb0, soft.y).rgb);
        });
      });
      const col = mix(ca, cb, useB).mul(deep.mul(0.2).oneMinus()).toVar();
      // Mixing dulls the colours, so they are pushed back out.
      col.assign(max(mix(vec3(luma(col)), col, deep.mul(0.4).add(1)), 0));
      col.addAssign(swell.mul(col.mul(0.5).add(0.02)));
      col.addAssign(u.flash.mul(col.mul(0.9).add(0.03)));

      const da = box(px, u.ra, u.corner.xy);
      const inA = clamp(float(0.5).sub(da), 0, 1);
      const pa = develop(col, px, mix(u.grain.x, u.grain.y, useB), u.cell).toVar();
      const around = clamp(box(px, u.rf, u.cornerF).add(0.5), 0, 1).mul(u.dim);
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
      const pb = develop(tb.sample(clamp(qb, 0, 1)).rgb, px, u.grain.y, u.cell);
      const db = box(px, u.rb, u.corner.zw);
      const inB = clamp(float(0.5).sub(db), 0, 1).mul(u.pair).mul(u.fadeB);
      const gutter = clamp(float(0.5).sub(db.sub(u.px.mul(9))), 0, 1)
        .mul(u.pair)
        .mul(u.fadeB);
      const g = u.ground.add(hash21(px).sub(0.5).div(255));
      const page = mix(g, pa, inA);
      return vec4(mix(mix(page, g, gutter), pb, inB), 1);
    })();
    this.screen = { quad: new QuadMesh(mat), u, tex: [ta, tb] };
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
    /** While the picture changes: the circle B is seen through, how far its edge fades either way, how far A and B are turned, and the size of B. */
    change?: { r: number; fade: number; turn: [a: number, b: number]; swell: number };
    ripple?: { r: number; v: number };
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
    u.fade.value = (o.change?.fade ?? 1) * dpr;
    this.live.forEach((rt, i) => {
      u.blur.value.setComponent(i, (rt.height / u.over[i].value.w) * BLUR);
    });
    u.turn.value.set(...(o.change?.turn ?? [0, 0]));
    u.swell.value = o.change?.swell ?? 1;
    u.ripple.value.set((o.ripple?.r ?? 0) * dpr, o.ripple?.v ?? 0);
    u.flash.value = o.flash;
    tex[0].value = this.live[0].texture;
    tex[1].value = this.live[1].texture;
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
