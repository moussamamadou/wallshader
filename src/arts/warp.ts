import {
  Fn,
  clamp,
  cos,
  exp,
  float,
  fract,
  length,
  min,
  mix,
  select,
  sin,
  sqrt,
  vec2,
  TAU,
  type N,
} from '../engine/tsl';
import { ceiling, hash11, sq, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * ShaderPaper's Warp Stripes: parallel stripes pushed aside by a few smooth swells. Lit stripes on a dark ground, so white
 * lettering stands on the picture, thinner at the top where the clock is. Squeezed stripes darken and stretched ones open up,
 * which gives the swells their volume.
 */
export const warp: ArtDef = {
  id: 'warp',
  name: 'Warp',
  line: 'Stripes pushed out of line by slow swells',
  loop: 10,
  params: [
    { id: 'count', label: 'Stripes', min: 6, max: 34, value: 16, ends: ['Few', 'Many'] },
    { id: 'push', label: 'Push', min: 0, max: 1.6, value: 0.9, ends: ['Straight', 'Pushed'] },
    { id: 'weight', label: 'Weight', min: 0.15, max: 0.8, value: 0.42, ends: ['Fine', 'Heavy'] },
    { id: 'swell', label: 'Swell', min: 0, max: 1, value: 0.55, ends: ['Even', 'Swollen'] },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0 },
    { id: 'light', label: 'Light', min: 0.12, max: 1, value: 0.3, ends: ['Dim', 'Bright'] },
  ],
  grab: ['angle', 'push'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Signal', seed: 1, palette: ['#070102', '#2b0407', '#8e0a16', '#d81420', '#ff4a32'], grain: 0.08 },
    {
      name: 'Cobalt',
      seed: 12,
      palette: ['#02030d', '#0b1252', '#1f30d8', '#4455ff', '#8a86ff'],
      params: { count: 22, push: 1.2 },
      grain: 0.08,
    },
    {
      name: 'Orchid',
      seed: 4,
      palette: ['#07020f', '#2a0752', '#6c12d0', '#b41ef0', '#ff4ad2'],
      params: { count: 12, weight: 0.5, angle: 0.785 },
      grain: 0.08,
    },
    {
      name: 'Jade',
      seed: 31,
      palette: ['#010806', '#032a1d', '#076e48', '#0aa05e', '#12b066'],
      params: { count: 26, weight: 0.36, push: 1.35 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, c, ramp }) => {
    const go = travel(th, motion).toVar();
    const h = (n: number) => hash11(seed.x.mul(9.3).add(n * 3.17));
    const ca = cos(k.angle).toVar(),
      sa = sin(k.angle).toVar();
    const freq = k.count.mul(0.5).toVar();
    const phase = Fn(([s]: N[]) => {
      const u = vec2(s.x.mul(ca).add(s.y.mul(sa)), s.y.mul(ca).sub(s.x.mul(sa))).toVar();
      const v = u.y.toVar();
      // Four swells, each going once round its own small circle per loop, alternately one way and the other.
      for (let i = 0; i < 4; i++) {
        const a = th.mul(i % 2 ? 1 : -1).add(h(30 + i).mul(TAU));
        const at = vec2(
          h(10 + i)
            .sub(0.5)
            .mul(3.2),
          h(20 + i)
            .sub(0.5)
            .mul(4.2),
        ).add(vec2(cos(a), sin(a)).mul(0.28).mul(motion));
        const size = h(40 + i)
          .mul(0.45)
          .add(0.5);
        const amp = h(50 + i)
          .sub(0.5)
          .mul(1.9)
          .mul(k.push)
          .mul(
            sin(th.add(h(60 + i).mul(TAU)))
              .mul(0.2)
              .mul(motion)
              .add(1),
          );
        v.addAssign(amp.mul(exp(sq(length(u.sub(at)).div(size)).negate())));
      }
      return v.mul(freq);
    });
    const v = phase(p).toVar();
    const grad = length(vec2(phase(p.add(vec2(px, 0))).sub(v), phase(p.add(vec2(0, px))).sub(v)))
      .max(1e-5)
      .toVar();
    // Two stripes go by in a loop.
    const f = fract(v.sub(go.mul(2 / TAU))).toVar();
    const duty = clamp(
      k.weight.add(k.swell.mul(p.y.mul(-0.12).add(sin(p.x.mul(1.3).add(p.y.mul(0.35)).add(h(70).mul(TAU))).mul(0.2)))),
      0.1,
      0.9,
    ).toVar();
    // Signed distance to the nearer edge of the lit stripe, in stripes, shared half and half over one and a half pixels.
    const g = select(f.greaterThan(duty), min(f.sub(duty), float(1).sub(f)).negate(), min(f, duty.sub(f))).toVar();
    const lit = clamp(g.div(grad.mul(1.5)).add(0.5), 0, 1).toVar();
    // Where the swell squeezes the stripes they dim, where it opens them they catch more light.
    const squeeze = grad.div(freq.mul(px)).toVar();
    const shade = clamp(float(1).div(sqrt(squeeze)), 0.55, 1.35).toVar();
    const tone = clamp(
      float(0.62)
        .sub(p.y.mul(0.12))
        .add(sin(p.x.mul(1.1).add(p.y.mul(0.4)).add(h(71).mul(TAU))).mul(0.22))
        .add(shade.sub(1).mul(0.5)),
      0,
      1,
    ).toVar();
    const stripe = ramp(tone.mul(0.55).add(0.45)).mul(shade.mul(0.5).add(0.5)).toVar();
    const ground = mix(c[0], c[1], 0.18).toVar();
    const col = mix(ground, stripe, lit).toVar();
    // Stripes finer than a pixel or two would shimmer, so they settle into their average.
    col.assign(mix(col, mix(ground, stripe, duty), clamp(grad.sub(0.3).div(0.3), 0, 1)));
    return ceiling(col, k.light);
  },
};
