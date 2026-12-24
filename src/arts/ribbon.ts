import {
  Loop,
  abs,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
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
import { hash11, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * ShaderPaper's Satin Ribbon, set turning. The tilt of the strip gives its apparent width, so it
 * pinches where it goes edge-on, and the same tilt gives the normal that catches the light.
 */
export const ribbon: ArtDef = {
  id: 'ribbon',
  name: 'Ribbon',
  line: 'Satin ribbon, turning in the dark',
  loop: 14,
  params: [
    { id: 'count', label: 'Ribbons', min: 1, max: 3, value: 2, step: 1 },
    { id: 'width', label: 'Width', min: 0.4, max: 1.8, value: 1 },
    { id: 'twist', label: 'Twist', min: 0.3, max: 2.4, value: 1.15, ends: ['Lazy', 'Tight'] },
    { id: 'swing', label: 'Swing', min: 0, max: 1.4, value: 0.8 },
    { id: 'sheen', label: 'Sheen', min: 0, max: 1.6, value: 1 },
    { id: 'thread', label: 'Thread', min: 0, max: 1, value: 0.35 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.3 },
  ],
  grab: ['light', 'twist'],
  // The phone pose is the same picture as the phone cut from the desktop: dark behind the clock, one crossing in the open below it.
  poses: {
    phone: { x: 0.14, y: 0.09, zoom: 1.376, turn: -0.95 },
    desktop: { x: 0.35, y: 0, zoom: 0.95, turn: -0.95 },
    ultrawide: { x: 0, y: 0, zoom: 0.95, turn: -1.25 },
  },
  presets: [
    { name: 'Lagoon', seed: 59, palette: ['#020817', '#06337a', '#0f8fe0', '#5ce0d8', '#f6f4d2'] },
    {
      name: 'Flamenco',
      seed: 13,
      palette: ['#160208', '#8f0726', '#f52a3c', '#ff8a5c', '#ffe6cf'],
      params: { count: 1, width: 1.35 },
    },
    {
      name: 'Neon silk',
      seed: 28,
      palette: ['#0a0224', '#5312d6', '#f22fb0', '#ff9a4d', '#fff1c4'],
      params: { count: 3, width: 0.8, twist: 1.4 },
    },
    {
      name: 'Lime',
      seed: 11,
      palette: ['#00231c', '#007a55', '#00d68f', '#b6ff5c', '#fbffd9'],
      params: { sheen: 0.8 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.95)).toVar();
    const H = normalize(L.add(vec3(0, 0, 1))).toVar();
    const go = travel(th, motion).toVar();
    const col = mix(c[0], mix(c[0], c[1], 0.5), exp(length(p.sub(vec2(0, 0.2)).mul(vec2(1, 0.7))).mul(-1.1))).toVar();
    Loop(3, ({ i }: N) => {
      const f = float(i).toVar();
      const on = f.lessThan(k.count.sub(0.5)).select(1, 0);
      const h = (n: number) =>
        hash11(
          f
            .mul(17.1)
            .add(seed.x.mul(3.7))
            .add(n * 5.31),
        );
      const mid = f.sub(k.count.sub(1).mul(0.5)).toVar();
      const q = rot2(p, h(1).sub(0.5).mul(0.35).add(mid.mul(0.16))).toVar();
      const amp = k.swing.mul(h(2).mul(0.16).add(0.24)).toVar();
      const w = h(3).mul(0.7).add(1.05).toVar();
      const ph = q.y
        .mul(w)
        .add(h(4).mul(6.283))
        .add(
          sin(th.add(f.mul(2)))
            .mul(motion)
            .mul(0.35),
        )
        .toVar();
      const dx = amp.mul(w).mul(cos(ph)).toVar();
      const run = sqrt(dx.mul(dx).add(1)).toVar();
      const d = q.x
        .sub(mid.mul(0.42))
        .sub(amp.mul(sin(ph)))
        .div(run)
        .toVar();
      const turn = q.y
        .mul(k.twist)
        .add(h(5).mul(6.283))
        .add(go.mul(f.mod(2).mul(-2).add(1)))
        .toVar();
      const ct = cos(turn).toVar(),
        st = sin(turn).toVar();
      // Edge-on, the strip narrows to its own thickness through a rounded waist, so the join has no corners.
      const half = sqrt(ct.mul(ct).add(0.0016)).mul(k.width.mul(0.42)).div(sqrt(k.count).mul(0.35).add(0.65)).toVar();
      const v = d.div(half).toVar();
      const soft = clamp(abs(d.sub(0.06)).sub(half).div(0.2), 0, 1).oneMinus();
      col.mulAssign(soft.mul(soft).mul(0.5).mul(on).oneMinus());
      // The colour rolls from one side to the other across the waist instead of switching along a line.
      const face = ct.div(sqrt(ct.mul(ct).add(0.0016))).toVar();
      const n = normalize(vec3(st.mul(face).mul(0.95).add(v.mul(0.42)), dx.mul(-0.25), abs(ct).add(0.12))).toVar();
      const fine = noise(vec3(v.mul(34), q.y.mul(1.6), f))
        .mul(k.thread)
        .toVar();
      const dif = clamp(dot(n, L).add(fine.mul(0.05)), 0, 1).toVar();
      const spec = pow(clamp(dot(normalize(n.add(vec3(fine.mul(0.05), 0, 0))), H), 0, 1), 22).toVar();
      const along = sin(q.y.mul(0.95).add(h(6).mul(6.283)))
        .mul(0.5)
        .add(0.5);
      const t = mix(along.mul(0.3).add(0.16), along.mul(0.5).add(0.32), face.mul(0.5).add(0.5));
      const body = ramp(t.add(dif.mul(0.24)))
        .mul(dif.mul(0.95).add(0.2))
        .toVar();
      body.addAssign(mix(c[4], c[3], 0.35).mul(spec).mul(0.62).mul(k.sheen));
      // Light grazing the hem.
      body.addAssign(
        c[3]
          .mul(smoothstep(0.93, 1, abs(v)))
          .mul(0.12)
          .mul(dif.add(0.2)),
      );
      body.mulAssign(pow(abs(v), 7).mul(0.32).oneMinus());
      const edge = smoothstep(half.sub(px), half.add(px), abs(d)).oneMinus();
      col.assign(mix(col, body, edge.mul(on)));
    });
    return col;
  },
};
