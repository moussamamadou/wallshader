import { Fn, abs, clamp, cos, dot, float, floor, fract, length, max, mix, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { fbm, hash11, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Stacked sheets cut along the contours of one terrain. Each sheet casts a real offset shadow on those below. */
export const strata: ArtDef = {
  id: 'strata', name: 'Strata', line: 'Cut sheets, stacked by height', loop: 18,
  params: [
    { id: 'sheets', label: 'Sheets', min: 5, max: 26, value: 12, step: 1 },
    { id: 'terrain', label: 'Terrain', min: 0.35, max: 1.8, value: 0.72, ends: ['Broad', 'Tight'] },
    { id: 'fold', label: 'Fold', min: 0, max: 1.6, value: 0.75 },
    { id: 'lift', label: 'Lift', min: 0, max: 1, value: 0.55, ends: ['Flat', 'Raised'] },
    { id: 'order', label: 'Colour order', min: 0, max: 1, value: 0.2, ends: ['Graded', 'Shuffled'] },
    { id: 'line', label: 'Survey lines', min: 0, max: 1, value: 0.2 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'lift'],
  poses: { phone: { x: 0, y: -0.3, zoom: 1 }, desktop: { x: 0.35, y: 0, zoom: 0.9 }, ultrawide: { x: 0.8, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Canyon', seed: 27, palette: ['#2b0f3a', '#b3203f', '#ff5a36', '#ffb35c', '#ffeccb'] },
    { name: 'Reef', seed: 101, palette: ['#04203a', '#00618f', '#00b1a9', '#8fe3b0', '#fdf3d0'], params: { terrain: 0.95 } },
    { name: 'Orchard', seed: 71, palette: ['#0c3b2e', '#2f8f4e', '#f2c230', '#ff7a4d', '#ffe9dc'], params: { order: 0.75, sheets: 9 } },
    { name: 'Survey', seed: 31, palette: ['#e9e4da', '#efeae1', '#f4f0e8', '#f8f5ef', '#fffefb'], params: { sheets: 20, line: 0, lift: 0.42 } },
  ],
  build: ({ p, px, orbit, seed, k, ramp }) => {
    const field = Fn(([q]: N[]) => {
      const w = vec2(
        noise(vec3(q.mul(0.8).add(seed.xy), seed.z.add(orbit.x.mul(0.1)))),
        noise(vec3(q.mul(0.8).add(seed.yz), seed.x.add(orbit.y.mul(0.1)))),
      ).mul(k.fold);
      const b = noise(vec3(q.add(w.mul(0.9)).mul(k.terrain).add(orbit.mul(0.06)), seed.y)).mul(1.05);
      const d = noise(vec3(q.add(w).mul(k.terrain).mul(2.3).add(9), seed.x.add(orbit.y.mul(0.14)))).mul(0.2);
      return clamp(b.add(d).mul(0.62).add(0.5), 0.001, 0.999);
    });
    const count = k.sheets;
    const f = field(p).mul(count).toVar();
    const e = 0.004;
    const g = vec2(field(p.add(vec2(e, 0))), field(p.add(vec2(0, e)))).mul(count).sub(f).div(e).toVar();
    const slope = max(length(g), 0.05).toVar();
    const i = floor(f).toVar();
    const inside = fract(f).div(slope).toVar(); // distance to this sheet's own cut edge

    const lift = k.lift.mul(0.17);
    const L = vec2(cos(k.light), sin(k.light));
    // March toward the light; a taller sheet nearby throws shadow that softens with distance.
    const shadow = (level: N) => {
      let s: N = float(0);
      for (const [d, w] of [[0.18, 0.5], [0.45, 0.4], [0.9, 0.3], [1.5, 0.2]] as const) {
        const over = field(p.add(L.mul(lift).mul(d))).mul(count).sub(level.add(1));
        s = max(s, smoothstep(-0.02, float(0.35).add(d * 0.5), over).mul(w + 0.22));
      }
      return s;
    };
    const paint = (level: N) => {
      const graded = level.add(0.5).div(count);
      const mixed = hash11(level.mul(7.13).add(seed.x));
      const base = ramp(mix(graded.mul(1.02), mixed, k.order));
      return base.mul(hash11(level.add(3.1)).mul(0.08).add(0.96));
    };
    const fibre = fbm(3)(vec3(p.mul(46), i)).mul(0.022).add(noise(vec3(p.x.mul(300), p.y.mul(260), i)).mul(0.016));
    const sh = shadow(i).toVar();
    const top = paint(i).mul(float(1).add(fibre)).toVar();
    // Sheets are gently bowed: tone drifts across each one.
    top.mulAssign(float(1.04).sub(smoothstep(0.35, 0, inside).mul(0.05)).add(dot(g.div(slope), L).negate().mul(0.035)));
    const shadowTint = mix(vec3(0.34, 0.26, 0.42), vec3(0.12, 0.09, 0.2), k.lift);
    const lit = top.mul(mix(vec3(1), shadowTint, sh)).toVar();
    // The cut edge: a bright lip facing the light, a thin core line facing away.
    const facing = dot(g.div(slope), L).negate();
    const lip = smoothstep(px.mul(2.6).add(0.0035), px.mul(0.6), inside);
    lit.addAssign(lit.add(0.12).mul(lip).mul(facing.mul(0.5).add(0.5)).mul(0.5).mul(k.lift.add(0.25)));
    const survey = smoothstep(px.mul(1.1), px.mul(0.4), abs(fract(f.mul(4)).sub(0.5)).sub(0.5).abs().div(slope.mul(4)));
    lit.mulAssign(float(1).sub(survey.mul(k.line).mul(0.4)));
    // Anti-aliased join with the sheet beneath.
    const under = paint(i.sub(1).max(0)).mul(mix(vec3(1), shadowTint, 0.72));
    return mix(under, lit, smoothstep(0, px.mul(1.2), inside));
  },
};
