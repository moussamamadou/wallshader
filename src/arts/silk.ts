import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  float,
  max,
  mix,
  normalize,
  pow,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** A draped height field with thread-aligned (anisotropic) highlights and shadow gathered in the folds. */
export const silk: ArtDef = {
  id: 'silk',
  name: 'Silk',
  line: 'Satin falling across a table edge',
  loop: 12,
  params: [
    { id: 'folds', label: 'Folds', min: 0.6, max: 3.2, value: 1.5, ends: ['Few', 'Many'] },
    { id: 'depth', label: 'Drape', min: 0.2, max: 1.5, value: 0.85, ends: ['Smooth', 'Deep'] },
    { id: 'twist', label: 'Twist', min: 0, max: 2, value: 0.95 },
    { id: 'crease', label: 'Crease', min: 0, max: 1, value: 0.45, ends: ['Soft', 'Sharp'] },
    { id: 'sheen', label: 'Sheen', min: 0, max: 1.5, value: 0.85, ends: ['Matte', 'Satin'] },
    { id: 'weave', label: 'Weave', min: 0, max: 1, value: 0.25 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.1 },
  ],
  grab: ['light', 'depth'],
  poses: { phone: { x: 0, y: 0, zoom: 0.95, turn: 0.35 }, desktop: { x: 0, y: 0, zoom: 0.8, turn: -0.75 } },
  presets: [
    { name: 'Vermilion', seed: 113, palette: ['#2a0210', '#9c0a24', '#f0341f', '#ff8a4c', '#ffe3c8'] },
    {
      name: 'Ultramarine',
      seed: 102,
      palette: ['#03041c', '#0d1c86', '#2b4bff', '#79a6ff', '#f0f4ff'],
      params: { folds: 1.2, depth: 1.1 },
    },
    {
      name: 'Orchid',
      seed: 2,
      palette: ['#1c0424', '#7a1a8c', '#e24bb4', '#ffa3c4', '#fff0ec'],
      params: { twist: 1.4 },
    },
    {
      name: 'Emerald',
      seed: 33,
      palette: ['#01140f', '#00613f', '#00c27a', '#8dffb0', '#f3ffe0'],
      params: { folds: 1.1, depth: 1.1 },
    },
  ],
  build: ({ p, th, orbit, motion, seed, k, ramp, c }) => {
    const height = Fn(([q0]: N[]) => {
      const q = vec2(q0).toVar();
      const w1 = noise(vec3(q.mul(vec2(0.62, 0.36)).add(orbit.mul(0.16)), seed.x));
      const w2 = noise(vec3(q.mul(vec2(1.1, 0.5)).add(seed.yz).sub(orbit.yx.mul(0.12)), seed.z));
      const warp = w1.mul(1.7).add(w2.mul(0.7)).mul(k.twist).toVar();
      const x = q.x.add(warp.mul(0.75)).mul(k.folds).toVar();
      const ridge = (v: N, sharp: N) => {
        const s = sin(v);
        const cusp = float(1).sub(sqrt(s.mul(s).add(0.012)).mul(1.55));
        return mix(s.mul(0.8), cusp, sharp);
      };
      const fine = noise(vec3(x.mul(2.4), q.y.mul(0.42).add(warp), seed.y)).toVar();
      const h = ridge(x.mul(2.1).add(sin(th).mul(0.35).mul(motion)), k.crease)
        .mul(0.52)
        .toVar();
      h.addAssign(
        ridge(
          x.mul(3.7).add(q.y.mul(1.1)).add(warp.mul(1.6)).add(cos(th).mul(0.4).mul(motion)).add(1.3),
          k.crease.mul(0.8),
        ).mul(0.24),
      );
      h.addAssign(
        sin(x.mul(7.3).sub(q.y.mul(1.7)).add(w2.mul(5)))
          .mul(0.055)
          .mul(w1.add(0.6)),
      );
      h.addAssign(
        ridge(
          x
            .mul(9.5)
            .add(fine.mul(4.5))
            .add(sin(th.add(q.y)).mul(0.3).mul(motion)),
          k.crease,
        )
          .mul(0.085)
          .mul(smoothstep(-0.25, 0.5, fine)),
      );
      h.addAssign(fine.mul(0.16));
      h.addAssign(w1.mul(0.5));
      return h.mul(k.depth);
    });
    const e = 0.006;
    const h0 = height(p).toVar();
    const dx = height(p.add(vec2(e, 0)))
      .sub(h0)
      .div(e)
      .mul(0.5)
      .toVar();
    const dy = height(p.add(vec2(0, e)))
      .sub(h0)
      .div(e)
      .mul(0.5)
      .toVar();
    const n = normalize(vec3(dx.negate(), dy.negate(), 1)).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.85)).toVar();
    // Shadow gathered where neighbouring cloth stands taller on the light side.
    const lh = vec2(cos(k.light), sin(k.light));
    const s1 = height(p.add(lh.mul(0.09))).sub(h0),
      s2 = height(p.add(lh.mul(0.22))).sub(h0);
    const shade = float(1).sub(smoothstep(0.02, 0.42, max(s1.mul(1.5), s2)).mul(0.62));
    const valley = smoothstep(-1.15, 0.55, h0.div(k.depth.max(0.2)));

    const diff = clamp(dot(n, L).mul(0.8).add(0.2), 0, 1);
    const thread = normalize(vec3(0.22, 1, 0).sub(n.mul(dot(vec3(0.22, 1, 0), n))));
    const V = vec3(0, 0, 1);
    const H = normalize(L.add(V));
    const th1 = dot(thread, H);
    const aniso = pow(sqrt(max(float(1).sub(th1.mul(th1)), 0)), 90).mul(max(dot(n, H), 0));
    const broad = pow(max(dot(n, H), 0), 9);
    const tone = diff
      .mul(shade)
      .mul(mix(float(0.62), float(1), valley))
      .toVar();

    const wv = rot2(p, 0.22).mul(420);
    const weave = sin(wv.x)
      .mul(sin(wv.y))
      .mul(0.5)
      .add(noise(vec3(p.x.mul(7), p.y.mul(240), 3)).mul(0.6))
      .mul(k.weave)
      .mul(0.075);
    const col = ramp(tone.mul(0.84).add(0.02).add(weave.mul(tone))).toVar();
    // Colour bleeding: lit cloth warms the shadow opposite it.
    col.addAssign(c[2].mul(float(1).sub(tone)).mul(broad).mul(0.12));
    col.addAssign(
      mix(c[3], c[4], 0.6)
        .mul(aniso.mul(0.55).add(broad.mul(0.3)))
        .mul(k.sheen)
        .mul(shade),
    );
    const rim = pow(float(1).sub(n.z), 2.2);
    col.addAssign(
      c[3]
        .mul(rim)
        .mul(0.28)
        .mul(k.sheen)
        .mul(abs(L.x.mul(n.x).add(L.y.mul(n.y))).add(0.15)),
    );
    return col;
  },
};
