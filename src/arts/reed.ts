import { Fn, abs, clamp, cos, exp, float, floor, fract, length, max, mix, pow, sin, smoothstep, sqrt, vec2, vec3, type N } from '../engine/tsl';
import { hash11, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Coloured light seen through fluted glass: each flute is a small lens that re-images the scene behind it. */
export const reed: ArtDef = {
  id: 'reed', name: 'Reed', line: 'A low sun behind fluted glass', loop: 16,
  params: [
    { id: 'flutes', label: 'Flutes', min: 3, max: 34, value: 11, ends: ['Wide', 'Narrow'] },
    { id: 'bend', label: 'Bend', min: 0, max: 1.5, value: 0.8, ends: ['Window', 'Lens'] },
    { id: 'size', label: 'Sun', min: 0.2, max: 1.3, value: 0.74 },
    { id: 'blur', label: 'Distance', min: 0.02, max: 1, value: 0.34, ends: ['Against glass', 'Far'] },
    { id: 'split', label: 'Prism', min: 0, max: 1, value: 0.4 },
    { id: 'edge', label: 'Glass edge', min: 0, max: 1, value: 0.5 },
    { id: 'angle', label: 'Glass angle', min: -1.57, max: 1.57, value: 0, safe: [-0.8, 0.8] },
  ],
  grab: ['angle', 'size'],
  poses: { phone: { x: 0, y: -0.3, zoom: 1 }, desktop: { x: 0.35, y: -0.1, zoom: 0.95 }, ultrawide: { x: 0.9, y: -0.1, zoom: 0.95 } },
  presets: [
    { name: 'Low sun', seed: 6, palette: ['#1b0b52', '#b0209a', '#ff3d4a', '#ff9e2c', '#ffeec2'] },
    { name: 'Matcha', seed: 13, palette: ['#04352c', '#1c8a55', '#a4d93a', '#f7ef6a', '#fffbe0'], params: { flutes: 7, bend: 1.1 } },
    { name: 'Swimming hall', seed: 22, palette: ['#04124a', '#1440e0', '#22a5ff', '#9be8ff', '#fff4e4'], params: { flutes: 17, size: 0.55 } },
    { name: 'Night bus', seed: 29, palette: ['#050507', '#31103f', '#e8265e', '#ff7a3a', '#ffe7c9'], params: { flutes: 22, blur: 0.6, angle: 0.45 } },
  ],
  build: ({ p, s, ext, th, orbit, motion, seed, k, ramp, c }) => {
    const scene = Fn(([q]: N[]) => {
      const drift = vec2(orbit.x.mul(0.09), orbit.y.mul(0.13));
      const haze = noise(vec3(q.mul(0.55).add(seed.xy).add(orbit.mul(0.1)), seed.z)).mul(0.24);
      const up = q.y.mul(0.24).add(0.34).add(haze);
      const sky = ramp(clamp(up.mul(0.62), 0.0, 0.62)).toVar();
      const d = length(q.sub(drift)).toVar();
      const soft = k.blur.mul(0.55).add(0.006);
      const disc = smoothstep(k.size.add(soft), k.size.sub(soft), d);
      const v = clamp(q.y.sub(drift.y).div(k.size).mul(0.5).add(0.5), 0, 1);
      const sun = ramp(mix(float(0.5), float(1), pow(v, 0.8)));
      const glow = exp(max(d.sub(k.size), 0).mul(-2.3));
      sky.addAssign(c[2].mul(glow).mul(0.5));
      // A second, cooler body passing behind gives the flutes something to disagree about.
      const m = q.sub(vec2(sin(th.add(seed.x)).mul(0.2).mul(motion).sub(0.75), k.size.mul(-1.35).add(cos(th).mul(0.08).mul(motion))));
      const disc2 = smoothstep(float(0.62).add(soft), float(0.62).sub(soft), length(m));
      sky.assign(mix(sky, ramp(clamp(float(0.36).sub(m.y.mul(0.28)), 0.08, 0.7)), disc2.mul(0.92)));
      return mix(sky, sun, disc);
    });
    const g = rot2(p, k.angle).toVar();
    const n = k.flutes.mul(0.5);
    const x = g.x.mul(n).add(0.5).toVar();
    const id = floor(x).toVar();
    const u = fract(x).sub(0.5).mul(2).toVar(); // -1..1 across a flute
    const w = float(1).div(n);
    // Cylinder optics: deflection grows toward the flute edge.
    const bulge = u.div(sqrt(max(float(1.18).sub(u.mul(u)), 0.05))).toVar();
    const wob = noise(vec3(id.mul(3.1), g.y.mul(0.5), seed.x)).mul(0.05);
    const image = (spread: N) => {
      const off = bulge.mul(spread).mul(k.bend).mul(w.mul(0.5).add(0.13));
      return scene(rot2(vec2(g.x.sub(off).add(wob.mul(k.bend)), g.y), k.angle.negate()));
    };
    const sp = k.split.mul(0.42);
    const col = vec3(image(float(1).sub(sp)).x, image(float(1)).y, image(float(1).add(sp)).z).toVar();
    // Glass body: a thin bright line on the lit shoulder, falloff into the groove.
    const groove = smoothstep(0.72, 1, abs(u));
    col.mulAssign(float(1).sub(groove.mul(groove).mul(k.edge).mul(0.62)));
    const shoulder = exp(abs(u.add(0.78)).mul(-15)).mul(0.24).add(exp(abs(u.sub(0.62)).mul(-9)).mul(0.07));
    col.addAssign(col.mul(0.65).add(c[4].mul(0.12)).mul(shoulder).mul(k.edge).mul(2));
    col.mulAssign(hash11(id.add(7)).mul(0.06).add(0.97));
    return col.mul(float(1.03).sub(smoothstep(0.5, 1.4, length(s.div(ext))).mul(0.16)));
  },
};
