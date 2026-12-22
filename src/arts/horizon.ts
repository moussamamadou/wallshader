import { Loop, clamp, cos, exp, float, length, max, mix, sin, smoothstep, sqrt, vec2, vec3, type N } from '../engine/tsl';
import { hash11, noise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const MOST = 12;

/** ShaderPaper's Horizon: ridges that take successive points on one sky, each shaded from its crest down. */
export const horizon: ArtDef = {
  id: 'horizon', name: 'Horizon', line: 'Ridge behind ridge, until the sky', loop: 20,
  params: [
    { id: 'ridges', label: 'Ridges', min: 3, max: MOST, value: 7, step: 1 },
    { id: 'height', label: 'Height', min: 0.1, max: 1.8, value: 0.95 },
    { id: 'terrain', label: 'Terrain', min: 0.4, max: 2, value: 0.95, ends: ['Rolling', 'Choppy'] },
    { id: 'shade', label: 'Shade', min: 0, max: 2, value: 1, ends: ['Flat', 'Deep'] },
    { id: 'mist', label: 'Mist', min: 0, max: 1.4, value: 0.55 },
    { id: 'line', label: 'Skyline', min: -0.4, max: 0.9, value: 0.3, ends: ['Low', 'High'] },
  ],
  grab: ['terrain', 'height'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Sorbet', seed: 7, palette: ['#5a0a3c', '#d8233f', '#f0568f', '#ff9a6b', '#ffd9a8'] },
    { name: 'Blue hour', seed: 19, palette: ['#050a2c', '#152a86', '#3c5ce0', '#9a8cf0', '#ffc2c9'], params: { mist: 0.9 } },
    { name: 'Rainforest', seed: 26, palette: ['#02211f', '#075a45', '#1fa06a', '#9bdc7a', '#fdf6bd'], params: { ridges: 9, terrain: 1.2 } },
    { name: 'Ember', seed: 41, palette: ['#1a0410', '#7a0f2a', '#e8391f', '#ff9a2e', '#ffe39a'], params: { ridges: 5, height: 1.25 } },
  ],
  build: ({ p, px, ext, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const top = ext.y.mul(k.line).toVar();
    const span = top.add(ext.y).toVar();
    const step = span.div(k.ridges).toVar();
    const up = clamp(p.y.sub(top).div(ext.y.sub(top).max(0.2)), 0, 1).toVar();
    // The sky deepens overhead, which is also where a clock sits.
    const sky = mix(ramp(0.97), ramp(0.7), smoothstep(-0.05, 0.75, up)).toVar();
    sky.assign(mix(sky, ramp(0.52), smoothstep(0.55, 1.25, up).mul(0.75)));
    sky.addAssign(c[4].mul(exp(length(p.sub(vec2(0.25, 0).add(vec2(0, top))).mul(vec2(0.8, 1.5))).mul(-2.2))).mul(0.22));
    const col = sky.toVar();
    Loop(MOST, ({ i }: N) => {
      const f = float(i).toVar();
      const on = f.lessThan(k.ridges.sub(0.5)).select(1, 0);
      const h = (n: number) => hash11(f.mul(11.3).add(seed.x.mul(5.1)).add(n * 7.7));
      const near = f.add(0.5).div(k.ridges).toVar();
      const a = step.mul(h(1).mul(0.4).add(0.62)).mul(k.height).toVar();
      const f1 = h(2).mul(1.5).add(1.1).mul(k.terrain).toVar(), f2 = h(3).mul(2).add(2.9).mul(k.terrain).toVar();
      const way = f.mod(2).mul(-2).add(1);
      const a1 = p.x.mul(f1).add(h(4).mul(6.283)).add(sin(th.add(f)).mul(motion).mul(near.mul(0.5).add(0.15))).toVar();
      const a2 = p.x.mul(f2).add(h(5).mul(6.283)).add(go.mul(way)).toVar();
      const base = top.sub(step.mul(f.add(0.35))).toVar();
      const y = base.add(a.mul(sin(a1).mul(0.68).add(sin(a2).mul(0.2)))).toVar();
      const dy = a.mul(cos(a1).mul(f1).mul(0.68).add(cos(a2).mul(f2).mul(0.2)));
      const d = y.sub(p.y).div(sqrt(dy.mul(dy).add(1))).toVar(); // positive inside the ridge
      const t0 = float(0.93).sub(near.mul(0.86)).toVar();
      const fall = clamp(max(d, 0).div(step.mul(1.9)), 0, 1).toVar();
      const body = ramp(t0.add(0.05).sub(fall.mul(0.2).mul(k.shade))).toVar();
      body.assign(mix(body, ramp(t0.add(0.2)), smoothstep(0.15, 1, fall).mul(k.mist).mul(0.55).mul(near.oneMinus().mul(0.6).add(0.4))));
      body.addAssign(ramp(t0.add(0.25)).mul(exp(max(d, 0).mul(-26))).mul(0.16));
      body.mulAssign(noise(vec3(p.mul(vec2(1.2, 3)), f.add(seed.y))).mul(0.035).add(1));
      // Each ridge lays a soft shade on the one behind it.
      col.mulAssign(exp(max(d.negate(), 0).mul(-9)).mul(0.13).mul(k.shade).mul(on).oneMinus());
      col.assign(mix(col, body, smoothstep(px.negate(), px, d).mul(on)));
    });
    return col;
  },
};
