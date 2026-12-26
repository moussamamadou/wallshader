import {
  Loop,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  min,
  mix,
  normalize,
  select,
  sin,
  smoothstep,
  vec2,
  vec3,
  TAU,
  type N,
} from '../engine/tsl';
import { ceiling, fbm, hash21, hash22, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const field = fbm(2);

/**
 * ShaderPaper's Voronoi Tiles: a few dozen large cells under a gentle warp, set in dark leading. Each cell is filled from its
 * own border inward: a lit pillow, rings that follow its outline, a glow toward its middle. The cells breathe as their centres
 * circle, and the rings run inward. Dark leading and deep colour, for white lettering.
 */
export const voronoi: ArtDef = {
  id: 'voronoi',
  name: 'Voronoi',
  line: 'Cells in dark leading, filled from the edge in',
  loop: 12,
  params: [
    { id: 'count', label: 'Cells', min: 0.9, max: 3.6, value: 1.6, ends: ['Large', 'Small'] },
    { id: 'warp', label: 'Warp', min: 0, max: 1.4, value: 0.5, ends: ['Straight', 'Wavy'] },
    { id: 'gap', label: 'Leading', min: 0.01, max: 0.1, value: 0.035, ends: ['Thin', 'Bold'] },
    { id: 'relief', label: 'Pillow', min: 0, max: 1.4, value: 0.9, ends: ['Flat', 'Puffed'] },
    { id: 'rings', label: 'Rings', min: 0, max: 1, value: 0, ends: ['None', 'Deep'] },
    { id: 'glow', label: 'Glow', min: 0, max: 1, value: 0.3, ends: ['Even', 'Glowing'] },
    { id: 'light', label: 'Light', min: 0.12, max: 1, value: 0.3, ends: ['Dim', 'Bright'] },
  ],
  grab: ['warp', 'count'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Ember', seed: 9, palette: ['#050101', '#3a0a04', '#8a1e06', '#d04210', '#ff7420'], grain: 0.08 },
    {
      name: 'Tidepool',
      seed: 18,
      palette: ['#01050a', '#032038', '#06507a', '#0a84a8', '#20b0c8'],
      params: { rings: 0.75, relief: 0.4, glow: 0 },
      grain: 0.08,
    },
    {
      name: 'Velvet',
      seed: 29,
      palette: ['#050108', '#2a0630', '#6a0c5a', '#b4126a', '#ff3a7a'],
      params: { glow: 1, relief: 0.3, count: 2.2 },
      grain: 0.08,
    },
    {
      name: 'Forest',
      seed: 37,
      palette: ['#010502', '#06200c', '#0e4a1c', '#1c7a2a', '#40a832'],
      params: { count: 1.25, gap: 0.05, rings: 0.4 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const warp = vec2(
      field(vec3(p.mul(0.7).add(seed.xy.mul(0.13)), seed.z)),
      field(vec3(p.mul(0.7).add(seed.yx.mul(0.17)).add(4), seed.z)),
    )
      .mul(k.warp)
      .mul(0.5);
    const u = p.mul(k.count).add(warp).add(seed.xy.mul(0.31)).toVar(),
      ip = floor(u).toVar(),
      fp = u.sub(ip).toVar();
    // Every centre goes once round its own small circle in a loop, so the cells swell and give way to each other.
    const site = (cell: N) => {
      const h = hash22(cell.add(seed.xy.mul(0.7))).toVar(),
        a = h.x.mul(TAU).add(th).toVar();
      return h
        .mul(0.6)
        .add(0.2)
        .add(
          vec2(cos(a), sin(a))
            .mul(0.2)
            .mul(clamp(motion, 0, 1)),
        );
    };
    const best = float(1e3).toVar(),
      mr = vec2(0).toVar(),
      mc = vec2(0).toVar();
    Loop(9, ({ i }: N) => {
      const o = vec2(float(i).mod(3), floor(float(i).div(3)))
        .sub(1)
        .toVar();
      const r = o
          .add(site(ip.add(o)))
          .sub(fp)
          .toVar(),
        d = dot(r, r).toVar();
      const less = d.lessThan(best).toVar();
      mr.assign(less.select(r, mr));
      mc.assign(less.select(o, mc));
      best.assign(less.select(d, best));
    });
    // Distance to the nearest border, in cells.
    const ed = float(1e3).toVar();
    Loop(25, ({ i }: N) => {
      const o = mc.add(vec2(float(i).mod(5), floor(float(i).div(5))).sub(2)).toVar();
      const r = o
          .add(site(ip.add(o)))
          .sub(fp)
          .toVar(),
        v = r.sub(mr).toVar();
      const d = dot(v, v)
        .greaterThan(1e-5)
        .select(dot(mr.add(r).mul(0.5), normalize(v.add(1e-6))), 1e3);
      ed.assign(min(ed, d));
    });
    const id = hash21(ip.add(mc).add(seed.xy.mul(1.3))).toVar();
    const w = px.mul(k.count).toVar(),
      e = ed.sub(k.gap).toVar();
    const base = ramp(id.mul(0.65).add(0.3)).toVar();
    // Glow: brighter toward the middle of the cell.
    const glow = smoothstep(0, 0.42, e).toVar();
    const col = base.mul(mix(float(1), glow.mul(glow).mul(0.75).add(0.35), k.glow)).toVar();
    // Rings follow the outline and run inward, two in a loop. Their edges are shared over a pixel and a half.
    const bw = float(0.09).toVar(),
      rp = e
        .div(bw)
        .sub(go.mul(2 / TAU))
        .toVar(),
      rf = fract(rp).toVar();
    const rw = w.div(bw).mul(1.5).toVar();
    const g = select(rf.lessThan(0.5), min(rf, float(0.5).sub(rf)), min(rf.sub(0.5), float(1).sub(rf)).negate());
    const band = clamp(g.div(rw).add(0.5), 0, 1).toVar();
    col.mulAssign(mix(float(1), band.mul(0.62).add(0.38), k.rings.mul(smoothstep(0, rw.mul(bw), e))));
    // The pillow: a rounded rim, lit on the side that faces the light and shaded on the other.
    const L = normalize(vec2(-0.6, 0.8)),
      rim = float(1)
        .sub(smoothstep(0, 0.22, e))
        .toVar(),
      lit = dot(normalize(mr.negate().add(1e-5)), L).toVar();
    col.mulAssign(
      rim
        .mul(lit)
        .mul(0.55)
        .mul(k.relief)
        .add(1)
        .mul(smoothstep(0, 0.5, e).mul(0.12).mul(k.relief).add(0.88)),
    );
    const inside = smoothstep(w.negate().mul(0.75), w.mul(0.75), e);
    return ceiling(mix(mix(c[0], c[1], 0.1), col, inside), k.light);
  },
};
