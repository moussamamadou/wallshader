import { Fn, abs, clamp, cos, float, floor, length, max, min, mix, select, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { hash23, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Square tiles, each with the same two quarter rings. Turned at random, they join into paths that never end. */
export const arcs: ArtDef = {
  id: 'arcs', name: 'Arcs', line: 'One tile, turned every way', loop: 16,
  params: [
    { id: 'count', label: 'Tiles', min: 0.8, max: 4.5, value: 1.7, ends: ['Large', 'Small'] },
    { id: 'bands', label: 'Rings', min: 1, max: 4, value: 3, step: 1 },
    { id: 'weight', label: 'Weight', min: 0.3, max: 1, value: 0.82, ends: ['Fine', 'Full'] },
    { id: 'round', label: 'Relief', min: 0, max: 1, value: 0.55, ends: ['Flat', 'Round'] },
    { id: 'mix', label: 'Colour mix', min: 0, max: 1, value: 0.35, ends: ['Ordered', 'Drifting'] },
    { id: 'angle', label: 'Angle', min: -0.8, max: 0.8, value: 0 },
  ],
  grab: ['angle', 'weight'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Studio', seed: 4, palette: ['#101a3c', '#1f4fd8', '#ff5b3a', '#ffb52e', '#fff3dc'] },
    { name: 'Two tone', seed: 15, palette: ['#111113', '#3c3b3f', '#8e8a84', '#d2ccc0', '#f6f1e6'], params: { mix: 0, round: 0.2 } },
    { name: 'Lacquer', seed: 23, palette: ['#22040c', '#8f1029', '#f0384a', '#ff9f8a', '#ffe7dc'], params: { round: 0.9, count: 1.3 } },
    { name: 'Mint', seed: 36, palette: ['#0a3d3a', '#148f7d', '#6fd6ad', '#d3f0b8', '#fffbe6'], params: { bands: 4, weight: 0.86, count: 1.35 } },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp }) => {
    const g = rot2(p, k.angle).mul(k.count).add(seed.xy.floor()).toVar();
    const id = floor(g).toVar(), h = hash23(id.add(5.1)).toVar();
    // Tiles stand still, so every path stays joined. Colour, light and weight move instead.
    const quarter = h.x.greaterThan(0.5).select(1, 0).toVar();
    const f = rot2(g.sub(id).sub(0.5), quarter.mul(Math.PI / 2)).toVar();
    const way = float(2.3).add(sin(th).mul(motion).mul(0.5)).toVar();
    const L = rot2(vec2(cos(way), sin(way)), quarter.mul(Math.PI / 2)).toVar();
    const drift = noise(vec3(p.mul(0.62).add(seed.yz), orbit.x.mul(0.45))).add(noise(vec3(p.mul(1.1).add(seed.xy), orbit.y.mul(0.45).add(4))).mul(0.5)).toVar();
    const weight = k.weight.mul(sin(th.sub(p.x.mul(0.9)).sub(p.y.mul(0.6))).mul(motion).mul(0.07).add(0.97)).toVar();
    const aa = px.mul(k.count).toVar();
    const n = k.bands.toVar();
    // The shadow between the two arcs closes to nothing where they touch, at the corners of the tile.
    const inner = smoothstep(0, 0.16, float(0.5).sub(max(abs(f.x), abs(f.y)))).toVar();
    const lay = Fn(([base, corner]: N[]) => {
      const v = f.sub(corner).toVar(), r = length(v).toVar();
      // Rings lie evenly about the middle of the tile's side, so they meet whichever way the neighbour is turned.
      const u = r.mul(n).toVar(), ring = clamp(floor(u), 0, n.sub(1)).toVar(), x = u.sub(ring).sub(0.5).div(weight.mul(0.5)).toVar();
      // The innermost ring is a whole disc, and the outermost runs right to the edge, so the two still meet across a join.
      x.assign(select(ring.lessThan(0.5), max(x, 0), select(ring.greaterThan(n.sub(1.5)), min(x, 0), x)));
      const w = aa.mul(n).div(weight.mul(0.5)).toVar();
      const on = smoothstep(w.add(1), float(1).sub(w), abs(x)).mul(smoothstep(aa, aa.negate(), r.sub(1)));
      const pair = min(ring, n.sub(1).sub(ring)); // the same colour from either corner
      const step = pair.add(0.5).div(max(floor(n.add(1).div(2)), 1));
      const tone = clamp(step.mul(0.9).add(0.12).add(drift.mul(k.mix).mul(0.62)), 0.12, 1);
      const across = v.div(max(r, 1e-3)).mul(clamp(x, -1, 1)).toVar();
      const lit = across.x.mul(L.x).add(across.y.mul(L.y)).toVar();
      const shine = smoothstep(0.42, 0.95, lit).mul(k.round);
      const body = ramp(tone).mul(lit.mul(0.42).mul(k.round).add(1).sub(x.mul(x).mul(0.2).mul(k.round))).add(ramp(1).mul(shine).mul(0.2));
      const under = smoothstep(1.7, 0.7, abs(x)).mul(k.round).mul(0.5).mul(smoothstep(0.06, 0, r.sub(1))).mul(inner);
      return mix(base.mul(float(1).sub(under)), body, on);
    });
    const ground = ramp(noise(vec3(p.mul(0.5).add(seed.yz), 2)).mul(0.07).add(0.07)).toVar();
    const one = lay(ground, vec2(-0.5, -0.5)).toVar();
    return lay(one, vec2(0.5, 0.5));
  },
};
