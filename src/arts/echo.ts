import { Loop, atan, clamp, cos, dot, exp, float, length, max, mix, normalize, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { hash11, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Discs laid one on another, each a little smaller and a little off centre. Only their rims are ever in the picture. */
export const echo: ArtDef = {
  id: 'echo', name: 'Echo', line: 'Round after round, never quite centred', loop: 16,
  params: [
    { id: 'rings', label: 'Rings', min: 5, max: 14, value: 9, step: 1 },
    { id: 'slip', label: 'Slip', min: 0, max: 1.4, value: 0.8, ends: ['Centred', 'Off centre'] },
    { id: 'reach', label: 'Size', min: 0.6, max: 1.6, value: 1, ends: ['Close', 'Wide'] },
    { id: 'depth', label: 'Depth', min: 0, max: 1.2, value: 0.7, ends: ['Flat', 'Deep'] },
    { id: 'turn', label: 'Colour turn', min: 0, max: 1.4, value: 0.8 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.4 },
  ],
  grab: ['light', 'slip'],
  // The middle stands past a corner of the screen.
  poses: { phone: { x: 0.9, y: -2.1, zoom: 1.35 }, desktop: { x: 1.55, y: -1.35, zoom: 1.3 }, ultrawide: { x: 2.2, y: -1.3, zoom: 1.5 } },
  presets: [
    { name: 'Afterglow', seed: 3, palette: ['#1b0a3d', '#6a1fb5', '#f03e7c', '#ff9d5c', '#ffeccb'] },
    { name: 'Deep blue', seed: 16, palette: ['#020824', '#0a2f9c', '#1f79f2', '#7cc8ff', '#eefaff'] },
    { name: 'Clay', seed: 28, palette: ['#3a120d', '#9c3a22', '#e27a4a', '#f6b98a', '#fff0df'], params: { rings: 7, depth: 0.95 } },
    { name: 'Chalk', seed: 37, palette: ['#b5bccb', '#ccd2dc', '#e0e4ea', '#f0f2f4', '#ffffff'], params: { turn: 0.3 } },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const L = vec2(cos(k.light), sin(k.light)).toVar();
    const col = ramp(noise(vec3(p.mul(0.35), seed.x)).mul(0.08).add(0.1)).toVar();
    Loop(14, ({ i }: N) => {
      const f = float(i).toVar(), t = f.div(k.rings).toVar();
      const on = f.lessThan(k.rings.sub(0.5)).select(1, 0);
      const h = hash11(f.mul(5.3).add(seed.x)).toVar();
      // Each disc leans its own way and is carried a small round by the loop.
      const a = f.mul(0.7).add(seed.y).add(th).toVar();
      const mid = vec2(cos(a), sin(a)).mul(motion.mul(0.5).add(0.5).min(1)).mul(k.slip).mul(0.17).mul(float(1).sub(t.mul(0.5)));
      const v = p.sub(mid).toVar(), r = length(v).toVar();
      const R = float(1).sub(t).mul(3.25).add(h.mul(0.12)).mul(k.reach).toVar();
      const d = r.sub(R).toVar(), out = max(d, 0);
      const inside = smoothstep(px, px.negate(), d).mul(on).toVar();
      const way = v.div(max(r, 1e-3)).toVar(), facing = dot(way, L).toVar();
      // The shadow falls longer on the side away from the light.
      const cast = float(0.12).sub(facing.mul(0.09)).toVar();
      col.mulAssign(float(1).sub(exp(out.div(cast).negate()).mul(0.62).mul(k.depth).mul(on).mul(float(1).sub(inside))));
      const round = sin(atan(v.y, v.x).add(f.mul(0.55)).add(seed.z)).mul(0.5).add(0.5).toVar();
      const tone = t.mul(0.78).add(round.mul(0.4).mul(k.turn)).sub(0.05).toVar();
      const deep = max(d.negate(), 0).toVar();
      const body = ramp(clamp(tone.add(exp(deep.mul(-3.2)).mul(0.13)), 0, 1)).toVar();
      body.addAssign(mix(c[3], c[4], 0.5).mul(exp(deep.div(0.012).negate())).mul(facing.mul(0.5).add(0.5)).mul(0.42).mul(k.depth));
      col.assign(mix(col, body, inside));
    });
    return col.mul(dot(normalize(vec3(p, 3)).xy, L).mul(0.08).add(1));
  },
};
