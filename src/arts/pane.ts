import {
  Fn,
  If,
  Loop,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  length,
  max,
  mix,
  normalize,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash22, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Thick cut glass in uneven panes. Every pane sees the same light from its own angle, and the bevels split it into colours. */
export const pane: ArtDef = {
  id: 'pane',
  name: 'Pane',
  line: 'Cut glass, splitting the light',
  loop: 20,
  params: [
    { id: 'count', label: 'Panes', min: 0.6, max: 3, value: 1.15, ends: ['Large', 'Small'] },
    { id: 'tilt', label: 'Tilt', min: 0, max: 1.5, value: 0.85, ends: ['Level', 'Tilted'] },
    { id: 'bevel', label: 'Bevel', min: 0.02, max: 0.3, value: 0.11, ends: ['Thin', 'Wide'] },
    { id: 'split', label: 'Split', min: 0, max: 1.4, value: 0.75, ends: ['Pure', 'Prism'] },
    { id: 'light', label: 'Light', min: 0.5, max: 1.5, value: 1, ends: ['Dark', 'Bright'] },
    { id: 'angle', label: 'Light angle', min: -3.14, max: 3.14, value: 0.8 },
  ],
  grab: ['angle', 'tilt'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Ultraviolet', seed: 4, palette: ['#04021a', '#3010f0', '#b81fff', '#ff6fae', '#fff0e6'] },
    {
      name: 'Ember',
      seed: 13,
      palette: ['#0c0204', '#a00a2a', '#ff3a1a', '#ffa51f', '#fff4c8'],
      params: { count: 1.5 },
    },
    {
      name: 'Glacier',
      seed: 22,
      palette: ['#010a1e', '#0046d8', '#00b4ff', '#74ffe0', '#ffffff'],
      params: { split: 1.1 },
    },
    {
      name: 'Acid',
      seed: 41,
      palette: ['#02080c', '#0048a8', '#00d08a', '#ccff1f', '#feffe0'],
      params: { tilt: 1.15 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp }) => {
    const L = vec2(cos(k.angle), sin(k.angle)).toVar();
    const light = Fn(([q]: N[]) => {
      const x = dot(q, L),
        y = dot(q, vec2(L.y.negate(), L.x));
      const v = sin(
        x
          .mul(1.45)
          .add(seed.x)
          .add(sin(y.mul(1.1).add(sin(th).mul(motion).mul(0.8))).mul(0.8))
          .add(sin(th.add(0.8)).mul(motion).mul(0.9)),
      );
      return smoothstep(-0.95, 1.4, v.add(sin(y.mul(1.9).add(seed.y).add(cos(th).mul(motion).mul(0.7))).mul(0.28))).mul(
        k.light,
      );
    });
    const u = p.mul(k.count).add(seed.xy.mul(0.37)).toVar(),
      ip = floor(u).toVar(),
      fp = u.sub(ip).toVar();
    // Corners drift on small circles, so panes grow and shrink but never jump.
    const site = (cell: N) => {
      const h = hash22(cell.add(120)).toVar(),
        a = h.x.mul(6.283).add(th).toVar();
      return h
        .mul(0.62)
        .add(0.19)
        .add(
          vec2(cos(a), sin(a))
            .mul(0.19)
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
    const edge = float(1e3).toVar(),
      dir = vec2(0, 1).toVar(),
      nc = vec2(0).toVar(),
      edge2 = float(1e3).toVar(),
      dir2 = vec2(0, 1).toVar();
    Loop(25, ({ i }: N) => {
      const o = mc.add(vec2(float(i).mod(5), floor(float(i).div(5))).sub(2)).toVar();
      const r = o
          .add(site(ip.add(o)))
          .sub(fp)
          .toVar(),
        v = r.sub(mr).toVar();
      const d = dot(v, v)
        .greaterThan(1e-5)
        .select(dot(mr.add(r).mul(0.5), normalize(v.add(1e-6))), 1e3)
        .toVar();
      const less = d.lessThan(edge).toVar(),
        to = normalize(v.add(1e-6)).toVar(),
        next = less.not().and(d.lessThan(edge2)).toVar();
      dir2.assign(less.select(dir, next.select(to, dir2)));
      edge2.assign(less.select(edge, next.select(d, edge2)));
      dir.assign(less.select(to, dir));
      nc.assign(less.select(o, nc));
      edge.assign(less.select(d, edge));
    });
    const leanOf = (o: N) => {
      const h = hash22(ip.add(o).add(57)).toVar();
      return h
        .sub(0.5)
        .mul(2)
        .add(
          vec2(sin(th.add(h.x.mul(6.283))), cos(th.add(h.y.mul(6.283))))
            .mul(0.35)
            .mul(motion),
        )
        .mul(k.tilt)
        .toVar();
    };
    const lean = leanOf(mc);
    // The bevel is a second flat face, cut at a steep angle toward the join.
    const w = px.mul(k.count).toVar(),
      b = k.bevel.toVar();
    const cut = smoothstep(b.add(w), b.sub(w), edge).toVar();
    const base = p.add(lean.mul(0.75)).add(mr.mul(-0.35).div(k.count).mul(k.tilt)).toVar();
    const see = (q: N, s: N, dir: N) => {
      const n = k.split.mul(s),
        d = dir.mul(n);
      return vec3(ramp(light(q.sub(d))).x, ramp(light(q)).y, ramp(light(q.add(d))).z);
    };
    const face = see(base, float(0.05), dir).toVar();
    const facing = dot(dir, L).toVar();
    const wallOf = (lean: N, dir: N) =>
      see(
        p
          .add(lean.mul(0.3))
          .sub(dir.mul(edge.div(b).mul(0.9).add(0.75)))
          .toVar(),
        float(0.3),
        dir,
      ).mul(dot(dir, L).mul(0.45).add(0.85));
    const wall = wallOf(lean, dir).toVar();
    // Two bevels of one pane share the pixels where they meet in a corner, or it breaks into steps.
    const corner = float(0.5)
      .sub(
        edge2
          .sub(edge)
          .div(length(dir2.sub(dir)).max(0.01))
          .div(w.mul(1.5)),
      )
      .mul(cut)
      .toVar();
    If(corner.greaterThan(0), () => {
      wall.assign(mix(wall, wallOf(lean, dir2), corner));
    });
    // So do two panes along their join.
    const shared = float(0.5)
      .sub(edge.div(w.mul(1.5)))
      .toVar();
    If(shared.greaterThan(0), () => {
      wall.assign(mix(wall, wallOf(leanOf(nc), dir.negate()), shared));
    });
    face.mulAssign(dot(lean, L).mul(0.22).add(0.95));
    // Shade gathers just inside the bevel, as it does in thick glass.
    face.mulAssign(float(1).sub(exp(max(edge.sub(b), 0).div(0.09).negate()).mul(0.38)));
    const col = mix(face, wall, cut).toVar();
    const ridge = exp(
      edge
        .sub(b)
        .abs()
        .div(max(w.mul(1.1), 0.007))
        .negate(),
    ).mul(smoothstep(-0.5, 0.9, facing));
    const seam = exp(edge.div(max(w.mul(1.1), 0.008)).negate());
    col.mulAssign(float(1).sub(seam.mul(0.6)));
    col.addAssign(ramp(float(0.95)).mul(ridge).mul(0.55));
    return col.mul(
      noise(vec3(p.mul(0.9), seed.z))
        .mul(0.06)
        .add(1),
    );
  },
};
