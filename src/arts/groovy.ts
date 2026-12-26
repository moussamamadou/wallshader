import {
  Fn,
  atan,
  clamp,
  exp,
  float,
  floor,
  fract,
  length,
  min,
  mix,
  mod,
  sin,
  sqrt,
  vec2,
  TAU,
  type N,
} from '../engine/tsl';
import { ceiling, hash11, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * ShaderPaper's Groovy Bloom: flat wavy bands fanning out from one point low on the screen, pinched there and billowing
 * to every edge. The billows travel outward. Each band lies on the next like cut paper. Hot, saturated sets, deep enough for white lettering.
 */
export const groovy: ArtDef = {
  id: 'groovy',
  name: 'Groovy',
  line: 'Wavy bands fanning out from one low point',
  loop: 12,
  params: [
    { id: 'tones', label: 'Colours', min: 3, max: 5, value: 5, step: 1 },
    { id: 'repeat', label: 'Repeats', min: 1, max: 3, value: 2, step: 1 },
    { id: 'focus', label: 'Focus', min: -1.8, max: 0.6, value: -0.9, ends: ['Low', 'High'] },
    { id: 'waves', label: 'Waves', min: 0, max: 1, value: 0.45, ends: ['Gentle', 'Wild'] },
    { id: 'twist', label: 'Twist', min: -2, max: 2, value: 0.6, ends: ['Left', 'Right'] },
    { id: 'depth', label: 'Paper depth', min: 0, max: 1.2, value: 0.3, ends: ['Print', 'Relief'] },
    { id: 'light', label: 'Light', min: 0.12, max: 1, value: 0.3, ends: ['Dim', 'Bright'] },
  ],
  grab: ['twist', 'focus'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: -0.15, zoom: 0.9 } },
  presets: [
    { name: 'Seventies', seed: 3, palette: ['#2a0a6e', '#0a5cff', '#e8127a', '#00a3a3', '#ff5c0a'], grain: 0.08 },
    {
      name: 'Disco',
      seed: 17,
      palette: ['#3d0090', '#9000ff', '#ff0090', '#ff2a2a', '#ff6a00'],
      params: { repeat: 3, twist: -0.9 },
      grain: 0.08,
    },
    {
      name: 'Lagoon',
      seed: 26,
      palette: ['#0a0a5a', '#3a10e0', '#0062ff', '#00a0c0', '#00a884'],
      params: { tones: 4, waves: 0.7 },
      grain: 0.08,
    },
    {
      name: 'Cherry',
      seed: 34,
      palette: ['#5a0040', '#c8005a', '#ff2050', '#ff5a1e', '#ff3ab4'],
      params: { tones: 3, repeat: 3, twist: 1.4 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp }) => {
    const go = travel(th, motion).toVar();
    const h = (n: number) => hash11(seed.x.mul(5.3).add(n * 1.93));
    const T = k.tones.toVar(),
      K = T.mul(k.repeat).toVar();
    const focus = vec2(0, k.focus).toVar();
    // Two or three billows round the focus: a whole number, so the bands close on themselves.
    const lobes = floor(h(1).mul(2)).add(2).toVar(),
      ph = h(2).mul(TAU).toVar(),
      freq = h(3).mul(4).add(3).toVar();
    const tw = k.twist
      .add(
        sin(th.add(h(4).mul(TAU)))
          .mul(0.25)
          .mul(motion),
      )
      .toVar();
    const amp = k.waves
      .mul(0.76)
      .add(0.04)
      .mul(Math.PI * 1.6)
      .div(K)
      .toVar();
    const band = Fn(([s]: N[]) => {
      const d = s.sub(focus),
        r = length(d).mul(0.5),
        a = atan(d.y, d.x);
      // The billows travel outward, two in a loop.
      const wob = sin(sqrt(r).mul(freq).mul(3).add(a.mul(lobes)).add(ph).sub(go.mul(2)));
      return a
        .sub(tw.mul(r))
        .sub(amp.mul(wob).mul(min(1, r.mul(4))))
        .div(TAU)
        .mul(K);
    });
    const v = band(p).toVar();
    // Differences taken the short way round, so the turn of the angle is not mistaken for an edge.
    const step = (w: N) => {
      const dv = w.sub(v);
      return dv.sub(K.mul(floor(dv.div(K).add(0.5))));
    };
    const grad = length(vec2(step(band(p.add(vec2(px, 0)))), step(band(p.add(vec2(0, px))))))
      .max(1e-5)
      .toVar();
    // Colours step through the set out of order, so neighbours always differ, even across the join of the circle.
    const toneOf = (b: N) => {
      const i = mod(mod(b, K).add(K), T),
        g = T.equal(4).select(1, 2);
      return ramp(fract(i.mul(g).div(T)).mul(T).div(T.sub(1)));
    };
    const b = floor(v).toVar(),
      f = fract(v).toVar();
    const below = f.div(grad).toVar(),
      above = f.oneMinus().div(grad).toVar();
    // Cut paper: a shade under the band above, a lit lip along the band's own edge.
    const shade = float(1).sub(exp(above.mul(px).div(0.08).negate()).mul(0.45).mul(k.depth));
    const lip = exp(below.mul(px).div(0.02).negate()).mul(0.2).mul(k.depth).add(1);
    const col = toneOf(b).mul(shade).mul(lip).toVar();
    const under = toneOf(b.sub(1)).mul(float(0.55).mul(k.depth).oneMinus());
    const over = toneOf(b.add(1)).mul(float(0.2).mul(k.depth).add(1));
    col.assign(mix(under, col, clamp(below.div(1.5).add(0.5), 0, 1)));
    col.assign(mix(over, col, clamp(above.div(1.5).add(0.5), 0, 1)));
    // At the focus the bands are finer than a pixel, so they settle into the colour they average to.
    col.assign(mix(col, ramp(float(0.5)).mul(0.85), clamp(grad.sub(0.35).div(0.3), 0, 1)));
    return ceiling(col, k.light);
  },
};
