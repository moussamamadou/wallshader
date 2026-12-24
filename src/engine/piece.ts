import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  HalfFloatType,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  NodeMaterial,
  OneFactor,
  OrthographicCamera,
  QuadMesh,
  RenderTarget,
  RGBAFormat,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  clamp,
  cos,
  float,
  max,
  min,
  mix,
  positionGeometry,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  TAU,
  type N,
} from './tsl';
import { hexToLinear, hexToOklab } from './color';
import { luma, oklabToLinear, rot2, shoulder } from './lib';
import type { ArtDef, Look, Pose } from './types';

export interface View {
  /** Full output size in pixels. */
  width: number;
  height: number;
  /** Region to draw, normalised, y down from the top-left. Defaults to everything. */
  tile?: { x: number; y: number; w: number; h: number };
  /** Size of a full tile when this one is cut short by the edge. Keeps pre-pass grids aligned. */
  lattice?: { w: number; h: number };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Pose for any aspect ratio, interpolated between the art-directed ones on a log scale. */
export function poseFor(def: ArtDef, aspect: number): Required<Pose> {
  const { phone, desktop } = def.poses;
  const ultra = def.poses.ultrawide ?? desktop;
  const la = Math.log(aspect),
    P = Math.log(9 / 19.5),
    D = Math.log(16 / 10),
    U = Math.log(32 / 9);
  const [a, b, t] =
    la < D ? [phone, desktop, clamp01((la - P) / (D - P))] : [desktop, ultra, clamp01((la - D) / (U - D))];
  const s = t * t * (3 - 2 * t);
  return {
    x: lerp(a.x, b.x, s),
    y: lerp(a.y, b.y, s),
    zoom: lerp(a.zoom, b.zoom, s),
    turn: lerp(a.turn ?? 0, b.turn ?? 0, s),
  };
}

export function makeTarget(width: number, height: number): RenderTarget {
  const rt = new RenderTarget(width, height, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  return rt;
}

/** A compiled artwork: one material, its uniforms, and an optional geometry pre-pass. */
export class Piece {
  readonly def: ArtDef;
  ready = false;
  private compiling?: Promise<void>;
  private quad: QuadMesh;
  private material: NodeMaterial;
  private u = {
    tile: uniform(new Vector4(0, 0, 1, 1)),
    /** Pre-pass lattice: origin and spacing in screen units. Snapped so neighbouring export tiles share vertices. */
    lattice: uniform(new Vector4(0, 0, 1, 1)),
    ext: uniform(new Vector2(1, 1)),
    focal: uniform(new Vector2()),
    zoom: uniform(1),
    turn: uniform(0),
    short: uniform(1000),
    phase: uniform(0),
    motion: uniform(1),
    seed: uniform(new Vector3()),
    quiet: uniform(0),
    /** Centre y, half height and side of the zone calmed for interface text. */
    zone: uniform(new Vector4(0.6, 0.3, 0, 0)),
  };
  private stops = Array.from({ length: 5 }, () => uniform(new Vector3()));
  private labs = Array.from({ length: 5 }, () => uniform(new Vector3()));
  private params: Record<string, N> = {};
  private pre?: { scene: Scene; camera: OrthographicCamera; mesh: Mesh; rt: RenderTarget };

  constructor(def: ArtDef) {
    this.def = def;
    for (const p of def.params) this.params[p.id] = uniform(p.value);
    const u = this.u;
    const th = u.phase.mul(TAU);
    const shared = {
      ext: u.ext,
      px: float(2).div(u.short).div(u.zoom),
      th,
      orbit: vec2(cos(th), sin(th)).mul(u.motion),
      motion: u.motion,
      seed: u.seed,
      k: this.params,
      c: this.stops as N[],
      ramp: this.ramp,
    };

    if (def.pre) this.buildPre(shared);

    this.material = new NodeMaterial();
    this.material.depthTest = false;
    this.material.depthWrite = false;
    this.material.fragmentNode = Fn(() => {
      const t = uv();
      const q = u.tile.xy.add(t.mul(u.tile.zw)).toVar(); // quad uv runs top-down
      const s = vec2(q.x.mul(2).sub(1), float(1).sub(q.y.mul(2)))
        .mul(u.ext)
        .toVar();
      const p = rot2(s.sub(u.focal), u.turn.negate()).div(u.zoom).toVar();
      const col = max(
        vec3(
          def.build({
            ...shared,
            p,
            s,
            q,
            pre: this.pre ? texture(this.pre.rt.texture, t) : undefined,
          }),
        ),
        0,
      ).toVar();
      col.assign(shoulder(col));
      // Quiet zone: compress contrast toward the local tone instead of laying a scrim over the art.
      const across = u.zone.w;
      const d = mix(q.y.sub(u.zone.x), q.x.sub(u.zone.x), across).abs().div(u.zone.y);
      const m = smoothstep(1.15, 0.25, d).mul(u.quiet);
      const l = luma(col);
      const target = mix(min(l, float(0.02).add(l.mul(0.22))), l, 0.12);
      col.mulAssign(mix(float(1), target.div(max(l, 1e-3)), m));
      return vec4(clamp(col, 0, 1), 1);
    })();
    this.quad = new QuadMesh(this.material);
  }

  private ramp = (t0: N): N => {
    const t = clamp(t0, 0, 1).mul(4);
    const c = this.labs;
    let lab: N = c[0];
    for (let i = 1; i < 5; i++)
      lab = mix(
        lab,
        c[i],
        smoothstep(0, 1, clamp(t.sub(i - 1), 0, 1))
          .mul(0.5)
          .add(clamp(t.sub(i - 1), 0, 1).mul(0.5)),
      );
    return oklabToLinear(lab);
  };

  private buildPre(shared: any) {
    const u = this.u;
    const { cells, instances, build } = this.def.pre!;
    // Portrait and landscape share one grid: cells are laid out square enough at any aspect.
    const nx = cells,
      ny = cells;
    const pos = new Float32Array((nx + 1) * (ny + 1) * 3);
    let o = 0;
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        pos[o++] = (x / nx) * 2 - 1;
        pos[o++] = (y / ny) * 2 - 1;
        pos[o++] = 0;
      }
    const idx = new Uint32Array(nx * ny * 6);
    o = 0;
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const a = y * (nx + 1) + x,
          b = a + 1,
          c = a + nx + 1,
          d = c + 1;
        idx.set([a, b, c, b, d, c], o);
        o += 6;
      }
    const base = new BufferGeometry();
    base.setAttribute('position', new BufferAttribute(pos, 3));
    base.setIndex(new BufferAttribute(idx, 1));
    const geo = new InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.instanceCount = instances;

    const project = (p: N) => {
      const s = rot2(p.mul(u.zoom), u.turn).add(u.focal).div(u.ext);
      const q = vec2(s.x.mul(0.5).add(0.5), float(0.5).sub(s.y.mul(0.5)));
      const t = q.sub(u.tile.xy).div(u.tile.zw);
      return vec2(t.x.mul(2).sub(1), float(1).sub(t.y.mul(2)));
    };
    const unproject = (g: N) => {
      const i = vec2(g)
        .add(1)
        .mul(0.5 * cells);
      return rot2(u.lattice.xy.add(i.mul(u.lattice.zw)).sub(u.focal), u.turn.negate()).div(u.zoom);
    };
    const out = build({ ...shared, grid: positionGeometry.xy, project, unproject });
    const mat = new NodeMaterial();
    mat.vertexNode = vec4(out.position, 0, 1);
    mat.fragmentNode = vec4(out.color, 1);
    mat.side = DoubleSide;
    mat.depthTest = false;
    mat.depthWrite = false;
    mat.transparent = true;
    mat.blending = CustomBlending;
    mat.blendEquation = AddEquation;
    mat.blendSrc = OneFactor;
    mat.blendDst = OneFactor;
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    const scene = new Scene();
    scene.background = new Color(0, 0, 0);
    scene.add(mesh);
    this.pre = { scene, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1), mesh, rt: makeTarget(4, 4) };
    this.pre.rt.samples = 4; // folds in the mesh are hard edges carrying HDR light
  }

  private apply(look: Look, phase: number, view: View, zone: [number, number, number], drawn: number) {
    const u = this.u;
    // A cut is drawn as a tile of the canvas it came from, so every piece shows exactly what was framed.
    const cut = look.cut ?? { x: 0, y: 0, w: 1, h: 1 };
    const width = view.width / cut.w,
      height = view.height / cut.h;
    const pose = poseFor(this.def, width / height);
    const short = Math.min(width, height);
    const part = view.tile ?? { x: 0, y: 0, w: 1, h: 1 };
    const tile = { x: cut.x + part.x * cut.w, y: cut.y + part.y * cut.h, w: part.w * cut.w, h: part.h * cut.h };
    u.tile.value.set(tile.x, tile.y, tile.w, tile.h);
    u.ext.value.set(width / short, height / short);
    u.focal.value.set(pose.x + look.x, pose.y + look.y);
    u.zoom.value = pose.zoom * look.zoom;
    u.turn.value = pose.turn + look.turn;
    // Edges are softened over the pixels really drawn, which are larger than the screen's when the live view lowers its resolution.
    u.short.value = short * Math.min(1, drawn / (view.width * part.w));
    u.phase.value = ((phase % 1) + 1) % 1;
    u.motion.value = look.motion;
    if (this.def.pre) {
      // Cover the tile plus the furthest a refracted ray can travel, on a grid every tile agrees about.
      const nominal = view.lattice ? { w: view.lattice.w * cut.w, h: view.lattice.h * cut.h } : tile;
      const margin = 0.42 * u.zoom.value,
        n = this.def.pre.cells;
      const span = (size: number, ext: number) => (2 * (size * ext + margin)) / (n - 1);
      const hx = span(nominal.w, u.ext.value.x),
        hy = span(nominal.h, u.ext.value.y);
      const cx = ((tile.x + tile.w / 2) * 2 - 1) * u.ext.value.x,
        cy = (1 - (tile.y + tile.h / 2) * 2) * u.ext.value.y;
      u.lattice.value.set(
        Math.floor((cx - (hx * (n - 1)) / 2) / hx) * hx,
        Math.floor((cy - (hy * (n - 1)) / 2) / hy) * hy,
        hx,
        hy,
      );
    }
    // Three decorrelated offsets, small enough to keep float precision in the noise.
    const s = look.seed;
    u.seed.value.set((s * 12.9898) % 61, (s * 78.233 + 11) % 53, (s * 37.719 + 5) % 47);
    u.quiet.value = look.quiet;
    u.zone.value.set(cut.y + zone[0] * cut.h, zone[1] * cut.h, 0, zone[2]);
    look.palette.forEach((hex, i) => {
      this.stops[i].value.set(...hexToLinear(hex));
      this.labs[i].value.set(...hexToOklab(hex));
    });
    for (const p of this.def.params) this.params[p.id].value = look.params[p.id] ?? p.value;
  }

  render(
    renderer: WebGPURenderer,
    rt: RenderTarget,
    look: Look,
    phase: number,
    view: View,
    zone: [number, number, number] = [0.2, 0.2, 0],
  ) {
    this.apply(look, phase, view, zone, rt.width);
    if (this.pre) {
      if (this.pre.rt.width !== rt.width || this.pre.rt.height !== rt.height) this.pre.rt.setSize(rt.width, rt.height);
      renderer.setRenderTarget(this.pre.rt);
      renderer.render(this.pre.scene, this.pre.camera);
    }
    renderer.setRenderTarget(rt);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
    this.ready = true;
  }

  /** Build the GPU pipeline ahead of first use so switching never hitches. */
  compile(renderer: WebGPURenderer, rt: RenderTarget): Promise<void> {
    return (this.compiling ??= (async () => {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      const job = renderer.compileAsync(this.quad, this.quad.camera);
      renderer.setRenderTarget(prev);
      await job;
      this.ready = true;
    })().catch((e) => {
      this.compiling = undefined;
      throw e;
    }));
  }

  dispose() {
    this.material.dispose();
    if (this.pre) {
      this.pre.rt.dispose();
      this.pre.mesh.geometry.dispose();
      (this.pre.mesh.material as NodeMaterial).dispose();
    }
  }
}
