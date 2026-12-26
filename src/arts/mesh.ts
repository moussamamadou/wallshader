import { Fn, If, floor, float, fract, max, min, mix, pow, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { ceiling, fbm, hash11, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const field = fbm(3);

/**
 * ShaderPaper's Mesh Gradient, after the Fragments lesson: a field warped through itself and read as satin folds in one hue,
 * dark to bright. The folds swirl and a sheen rolls across them. The poster's horizontal slats, each showing the satin a little
 * to one side, are a slider that starts at none: on a phone they read as a fault. The brightest fold stays dark enough for white lettering.
 */
export const mesh: ArtDef = {
  id: 'mesh',
  name: 'Mesh',
  line: 'Satin folds in one deep colour',
  loop: 12,
  params: [
    { id: 'slats', label: 'Slats', min: 0, max: 16, value: 0, ends: ['None', 'Many'] },
    { id: 'folds', label: 'Folds', min: 4, max: 30, value: 15, ends: ['Few', 'Many'] },
    { id: 'warp', label: 'Warp', min: 0.4, max: 4.4, value: 2.2, ends: ['Calm', 'Wild'] },
    { id: 'sheen', label: 'Sheen', min: 0.5, max: 5, value: 2, ends: ['Broad', 'Fine'] },
    { id: 'shift', label: 'Slat shift', min: 0, max: 0.4, value: 0.1, ends: ['Aligned', 'Shifted'] },
    { id: 'light', label: 'Light', min: 0.12, max: 1, value: 0.3, ends: ['Dim', 'Bright'] },
  ],
  grab: ['warp', 'folds'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.85 } },
  presets: [
    { name: 'Cobalt', seed: 8, palette: ['#010214', '#040c4a', '#0c26b0', '#2a4cf0', '#6a86ff'], grain: 0.1 },
    {
      name: 'Garnet',
      seed: 19,
      palette: ['#0c0104', '#3a0410', '#880a22', '#d01a34', '#ff5a5a'],
      params: { folds: 11 },
      grain: 0.1,
    },
    {
      name: 'Emerald',
      seed: 24,
      palette: ['#000a06', '#012a18', '#045c34', '#088a4c', '#1ab868'],
      params: { warp: 3 },
      grain: 0.1,
    },
    {
      name: 'Amethyst',
      seed: 39,
      palette: ['#06010f', '#22064a', '#4e0fa0', '#8a28e8', '#c070ff'],
      params: { sheen: 2.6, folds: 18 },
      grain: 0.1,
    },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp }) => {
    const go = travel(th, motion).toVar();
    const h = (n: number) => hash11(seed.x.mul(3.7).add(n * 2.3));
    const o1 = vec2(h(1), h(2)).mul(10).toVar(),
      o2 = vec2(h(3), h(4)).mul(10).add(3.1).toVar();
    const satin = Fn(([s]: N[]) => {
      // The domain drifts round a small circle, so the folds swirl and come back.
      const a = s.add(orbit.mul(0.16)).toVar();
      const q = vec2(field(vec3(a.mul(0.5).add(o1), seed.z)), field(vec3(a.mul(0.5).add(o2), seed.z)))
        .mul(0.5)
        .toVar();
      const t = field(vec3(a.mul(0.45).add(q.mul(k.warp)), seed.y)).mul(0.45);
      // The sheen rolls across the folds, once in a loop.
      const lit = sin(t.mul(k.folds).add(q.x.mul(5)).sub(go))
        .mul(0.5)
        .add(0.5);
      return ramp(pow(lit, k.sheen).mul(0.95).add(0.03)).mul(lit.mul(0.25).add(0.75));
    });
    const n = k.slats.mul(0.5).toVar(),
      on = n.greaterThan(0.25).toVar();
    const y = p.y.mul(n).toVar(),
      j = floor(y).toVar(),
      f = fract(y).toVar();
    const lean = (i: N) =>
      vec2(
        hash11(i.add(seed.x.mul(13.1)))
          .sub(0.5)
          .mul(k.shift)
          .mul(on.select(1, 0)),
        0,
      );
    const col = satin(p.add(lean(j))).toVar();
    // Each slat is a little rounded: lit at its top, shaded at its foot.
    const round = (f: N) =>
      smoothstep(0, 0.35, f)
        .mul(float(1).sub(smoothstep(0.88, 1, f)))
        .mul(0.2)
        .add(0.8);
    // Two slats share the pixels along their join, or the shift between them would cut a step.
    const w = px.mul(n).mul(1.5).toVar(),
      near = min(f, f.oneMinus()).toVar();
    If(on.and(near.lessThan(w.mul(0.5))), () => {
      const other = j.add(f.lessThan(0.5).select(-1, 1));
      col.assign(mix(satin(p.add(lean(other))), col, near.div(max(w, 1e-5)).add(0.5)));
    });
    col.mulAssign(on.select(round(f), 1));
    return ceiling(col, k.light);
  },
};
