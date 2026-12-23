import { Fn, abs, clamp, cos, exp, float, max, mix, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Wet paint pulled across the whole surface with a wide blade, down and then over. Where the blade skipped, the first pull shows. */
export const drag: ArtDef = {
  id: 'drag', name: 'Drag', line: 'Wet paint, one pull of the blade', loop: 18,
  params: [
    { id: 'pull', label: 'Pull', min: 0, max: 1.6, value: 0.9, ends: ['Short', 'Long'] },
    { id: 'cover', label: 'Coverage', min: -0.6, max: 0.8, value: 0.12, ends: ['Skipping', 'Full'] },
    { id: 'streak', label: 'Streaks', min: 0, max: 1.5, value: 0.85, ends: ['Smooth', 'Ragged'] },
    { id: 'thick', label: 'Thickness', min: 0, max: 1.5, value: 0.8 },
    { id: 'size', label: 'Colour size', min: 0.5, max: 2, value: 1, ends: ['Broad', 'Fine'] },
    { id: 'angle', label: 'Angle', min: -1.57, max: 1.57, value: 0.12 },
  ],
  grab: ['angle', 'pull'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Cadmium', seed: 8, palette: ['#0e1120', '#1d3a8a', '#e8382c', '#f6a03a', '#f7ecd9'], grain: 0.2 },
    { name: 'Sea glass', seed: 17, palette: ['#07191c', '#0f5a5c', '#4aa58f', '#c9dcc0', '#f8f3e4'], grain: 0.2 },
    { name: 'Graphite', seed: 25, palette: ['#0c0d0f', '#33363c', '#7d7f84', '#c9c6bf', '#f6f2ea'], params: { streak: 1.1 }, grain: 0.24 },
    { name: 'Magenta', seed: 41, palette: ['#150720', '#5a1a9c', '#e62f8a', '#ff9f86', '#fff0df'], params: { angle: -0.35 }, grain: 0.2 },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp }) => {
    // Coarse hairs of the blade fade out before they get finer than a pixel.
    const fine = smoothstep(0.02, 0.006, px).toVar();
    const hair = Fn(([v, s]: N[]) => noise(vec3(v.x.mul(0.45), v.y.mul(11), s)).mul(0.5).add(noise(vec3(v.x.mul(0.8), v.y.mul(31), s)).mul(0.32)).add(noise(vec3(v.x.mul(1.3), v.y.mul(74), s)).mul(0.2).mul(fine)))
      .setLayout({ name: 'dragHair', type: 'float', inputs: [{ name: 'v', type: 'vec2' }, { name: 's', type: 'float' }] });
    /** x: tone, y: height of the paint, z: how much of the pull is left here. */
    const pass = (v: N, s: number) => {
      const h = hair(v, seed.x.add(s)).toVar();
      const long = noise(vec3(v.y.mul(1.4).add(s), seed.y, orbit.x.mul(0.35))).mul(0.8).toVar();
      const sway = sin(th.add(v.y.mul(1.7)).add(s)).mul(motion).mul(0.07);
      const from = vec2(v.x.mul(0.36).add(long.add(h.mul(0.55).mul(k.streak)).mul(k.pull)).add(sway), v.y.mul(0.95).add(h.mul(0.05))).mul(k.size).toVar();
      const t = noise(vec3(from.mul(1.15).add(seed.yz), s)).add(noise(vec3(from.mul(2.6).add(seed.zx), s + 4)).mul(0.36));
      const left = noise(vec3(v.x.mul(0.62).add(long.mul(0.8)).add(h.mul(0.5)), v.y.mul(1.25), s + 9)).add(h.mul(0.75).mul(k.streak)).add(sin(th.add(s)).mul(motion).mul(0.03));
      return vec3(t, h, left);
    };
    const q = rot2(p, k.angle.negate()).toVar();
    const under = pass(vec2(q.y, q.x), 3.7).toVar(), over = pass(q, 1.2).toVar();
    const e = 0.0045;
    const step = (v: N, s: number, h: N) => hair(v.add(vec2(0, e)), seed.x.add(s)).sub(h);
    const rough = step(q, 1.2, over.y).toVar();
    const lu = step(vec2(q.y, q.x), 3.7, under.y).mul(k.thick).clamp(-0.35, 0.35).toVar(), lo = rough.mul(k.thick).clamp(-0.35, 0.35).toVar();
    const a = ramp(clamp(under.x.mul(0.85).add(0.3), 0.02, 0.98)).mul(lu.mul(1.5).add(0.86)).toVar();
    const b = ramp(clamp(over.x.mul(0.95).add(0.62), 0.04, 1)).mul(lo.mul(1.7).add(1)).toVar();
    const edge = over.z.add(k.cover).toVar();
    // Torn edges change fast across the pull, so they are softened by as much as they change within one pixel.
    const soft = abs(rough).div(e).mul(k.streak.mul(0.75).add(0.5)).mul(px).add(0.012).toVar();
    const on = smoothstep(soft.negate(), soft, edge).toVar();
    // The upper paint throws a little shade on the lower, and piles up along its own torn edge.
    a.mulAssign(float(1).sub(exp(max(edge.negate(), 0).div(0.07).negate()).mul(0.45).mul(k.thick)));
    b.mulAssign(exp(max(edge, 0).div(0.05).negate()).mul(0.22).mul(k.thick).add(1));
    const col = mix(a, b, on).toVar();
    return col.mul(cos(q.x.mul(0.3)).mul(0.05).add(0.96));
  },
};
