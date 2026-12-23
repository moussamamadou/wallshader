import { clamp, cos, dot, float, floor, length, max, mix, mod, normalize, pow, sin, smoothstep, vec2, vec3 } from '../engine/tsl';
import { hash21, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Rows of round scales, each row laid over the one below. A wave lifts them in turn, and every scale catches the light as it tips. */
export const scales: ArtDef = {
  id: 'scales', name: 'Scales', line: 'A thousand scales, one ripple', loop: 14,
  params: [
    { id: 'count', label: 'Scales', min: 1.4, max: 7, value: 3, ends: ['Large', 'Small'] },
    { id: 'wave', label: 'Ripple', min: 0, max: 1.6, value: 0.9, ends: ['Still', 'Strong'] },
    { id: 'reach', label: 'Ripple length', min: 0.3, max: 2, value: 0.85, ends: ['Long', 'Short'] },
    { id: 'lift', label: 'Overlap', min: 0, max: 1, value: 0.6, ends: ['Flat', 'Raised'] },
    { id: 'ribs', label: 'Growth lines', min: 0, max: 1, value: 0.35 },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.4, value: 0.8 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.1 },
  ],
  grab: ['light', 'wave'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Koi', seed: 6, palette: ['#3d0a12', '#a8201a', '#f2542d', '#ffb37a', '#fff3e0'] },
    { name: 'Peacock', seed: 17, palette: ['#04122b', '#0b4a6f', '#0fa3a3', '#8fe0a8', '#fff6c9'], params: { wave: 1.1 } },
    { name: 'Gilt', seed: 23, palette: ['#1c0f05', '#6b3d10', '#c98a2b', '#f3cf7a', '#fffbe9'], params: { count: 2.3, gloss: 1.1 } },
    { name: 'Shell pink', seed: 41, palette: ['#8c4a6b', '#d88aa0', '#f4bdbb', '#fde2d4', '#fffaf4'], params: { count: 3.8, ribs: 0.6 } },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp, c }) => {
    const ROW = 0.42, R = 0.6;
    const g = rot2(p, float(0.09)).mul(k.count).toVar();
    const aa = px.mul(k.count).div(R).mul(0.8).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.85)).toVar();
    const H = normalize(L.add(vec3(0, 0, 1))).toVar();
    const j0 = floor(g.y.div(ROW)).toVar();
    const col = vec3(0).toVar();
    // Painted from the lowest row up, so each row lies over the one below it.
    for (let r = -1; r < 3; r++) {
      const j = j0.add(r).toVar();
      const half = mod(j, 2).mul(0.5);
      const at = vec2(floor(g.x.add(half)).add(0.5).sub(half), j.mul(ROW)).toVar();
      const l = g.sub(at).div(R).toVar();
      const d = length(l).toVar();
      const where = at.div(k.count).toVar();
      // One travelling wave, bent by slow noise, tips the scales in turn.
      const bend = noise(vec3(where.mul(0.7).add(seed.xy), seed.z.add(orbit.x.mul(0.25)))).toVar();
      const ph = where.x.mul(0.8).add(where.y.mul(1.25)).mul(k.reach).mul(2.6).add(bend.mul(2.2));
      const tip = sin(ph.sub(th)).mul(k.wave).mul(motion.mul(0.5).add(0.5).min(1)).toVar();
      const n = normalize(vec3(l.x.mul(0.62), l.y.mul(0.5).add(tip.mul(0.55)).add(0.12), 1)).toVar();
      const lit = clamp(dot(n, L), 0, 1).toVar();
      const h = hash21(at.mul(2).add(31.7)).toVar();
      const rib = sin(d.mul(38)).mul(0.018).mul(k.ribs).mul(smoothstep(0.12, 0.02, aa));
      const tone = lit.mul(0.62).add(tip.mul(0.13)).add(bend.mul(0.16)).add(h.sub(0.5).mul(0.07)).add(rib).add(0.12).sub(l.y.add(0.3).mul(0.1));
      const body = ramp(tone).mul(lit.mul(0.5).add(0.62)).toVar();
      body.addAssign(c[4].mul(pow(max(dot(n, H), 0), 46)).mul(k.gloss).mul(0.5));
      // A lit lip along the lower edge.
      const lip = smoothstep(0.86, 0.985, d).mul(smoothstep(0.35, -0.5, l.y)).toVar();
      body.addAssign(mix(c[3], c[4], 0.5).mul(lip).mul(lit.mul(0.4).add(0.08)).mul(k.lift.mul(0.6).add(0.4)));
      // Its shadow on the rows already painted, longer where the scale is tipped up.
      const drop = l.add(L.xy.mul(k.lift).mul(0.16).add(vec2(0, k.lift.mul(0.05))));
      const reach = k.lift.mul(0.42).mul(tip.mul(0.35).add(0.8)).add(0.05);
      const shade = smoothstep(reach.add(1), 0.9, length(drop)).mul(0.72);
      col.mulAssign(mix(vec3(1), mix(vec3(0.3, 0.2, 0.32), vec3(0.16, 0.1, 0.2), k.lift), shade));
      col.assign(mix(col, body, smoothstep(aa.add(1), float(1).sub(aa), d)));
    }
    return col;
  },
};
