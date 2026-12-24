import { Fn, clamp, cos, exp, float, floor, fract, length, min, mix, mod, sin, vec2, type N } from '../engine/tsl';
import { hash11, sq, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** ShaderPaper's Wave Bands: one wave repeated at a shifted phase, bulging through two soft swells. */
export const waves: ArtDef = {
  id: 'waves',
  name: 'Waves',
  line: 'Flat stripes that refuse to lie flat',
  loop: 12,
  params: [
    { id: 'bands', label: 'Bands', min: 4, max: 26, value: 11, ends: ['Few', 'Many'] },
    { id: 'tones', label: 'Tones', min: 2, max: 5, value: 5, step: 1 },
    { id: 'wave', label: 'Wave', min: 0, max: 1.6, value: 0.8, ends: ['Calm', 'Rough'] },
    { id: 'bulge', label: 'Bulge', min: 0, max: 1.6, value: 0.9 },
    { id: 'lift', label: 'Paper depth', min: 0, max: 1.2, value: 0.45, ends: ['Print', 'Relief'] },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: -0.35 },
  ],
  grab: ['angle', 'bulge'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Riviera', seed: 9, palette: ['#0b2a6b', '#1a7fd6', '#ff5a3c', '#ffb347', '#fff3d9'] },
    {
      name: 'Op',
      seed: 16,
      palette: ['#0c0c0e', '#4b4a4d', '#8f8c88', '#cfcac2', '#f5f0e6'],
      params: { tones: 2, bands: 17, lift: 0, bulge: 1.25, angle: 0 },
    },
    {
      name: 'Jungle',
      seed: 27,
      palette: ['#06302a', '#0f7a55', '#4cc27a', '#c6e66a', '#fff6c8'],
      params: { bands: 9, wave: 1.15 },
    },
    {
      name: 'Roller disco',
      seed: 38,
      palette: ['#3b0a6b', '#a01fc9', '#ff3f8e', '#ff9152', '#ffe19c'],
      params: { bands: 14, angle: 0.9 },
    },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, c }) => {
    const go = travel(th, motion).toVar();
    const h = (n: number) => hash11(seed.x.mul(9.3).add(n * 3.17));
    const ca = cos(k.angle).toVar(),
      sa = sin(k.angle).toVar();
    const phase = Fn(([s]: N[]) => {
      const u = vec2(s.x.mul(ca).add(s.y.mul(sa)), s.y.mul(ca).sub(s.x.mul(sa))).toVar();
      const w = sin(u.x.mul(h(1).mul(1.1).add(2.1)).add(u.y.mul(0.55)).add(go))
        .mul(0.115)
        .mul(k.wave)
        .toVar();
      const b1 = exp(
        sq(length(u.sub(vec2(h(2).sub(0.5), h(3).sub(0.5).mul(1.4)).add(orbit.mul(0.1)))).div(0.62)).negate(),
      );
      const b2 = exp(
        sq(
          length(u.sub(vec2(h(4).sub(0.5).mul(1.8), h(5).sub(0.5).mul(2.6)).sub(orbit.yx.mul(0.12)))).div(0.5),
        ).negate(),
      );
      return u.y
        .add(w)
        .add(b1.sub(b2.mul(0.8)).mul(0.3).mul(k.bulge))
        .mul(k.bands)
        .mul(0.5)
        .add(60);
    });
    const v = phase(p).toVar();
    const grad = length(vec2(phase(p.add(vec2(px, 0))).sub(v), phase(p.add(vec2(0, px))).sub(v)))
      .max(1e-5)
      .toVar();
    const tone = (id: N) => {
      // Walk up and down the chosen tones, so neighbours always sit next to each other in the palette.
      const n = k.tones.toVar(),
        m = mod(id, n.mul(2).sub(2)).toVar();
      const i = min(m, n.mul(2).sub(2).sub(m)).div(n.sub(1)).mul(4).add(0.001).toVar();
      const col = c[0].toVar();
      for (let j = 1; j < 5; j++) col.assign(mix(col, c[j], clamp(i.sub(j - 1), 0, 1)));
      return col;
    };
    const id = floor(v).toVar(),
      f = fract(v).toVar();
    const inPx = f.div(grad).toVar(),
      leftPx = f.oneMinus().div(grad).toVar();
    // Cut-paper reading: a lit lower lip and the shade of the band above.
    const shade = exp(f.oneMinus().mul(-5)).mul(0.5).mul(k.lift).oneMinus();
    const lip = exp(f.mul(-16)).mul(0.22).mul(k.lift).add(1);
    const col = tone(id).mul(shade).mul(lip).toVar();
    const under = tone(id.sub(1)).mul(float(0.5).mul(k.lift).oneMinus());
    const over = tone(id.add(1)).mul(float(0.22).mul(k.lift).add(1));
    col.assign(mix(under, col, clamp(inPx.add(0.5), 0, 1)));
    col.assign(mix(over, col, clamp(leftPx.add(0.5), 0, 1)));
    return col;
  },
};
