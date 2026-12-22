import { Break, Fn, If, Loop, abs, clamp, cos, float, floor, fract, length, max, min, mix, select, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { fourTap, softNoise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const EL = 0.6155;
const S = Math.sin(EL), C = Math.cos(EL), R = Math.SQRT1_2;

/** ShaderPaper's Pin Field: square columns seen isometrically and traced cell by cell through the grid. */
export const pins: ArtDef = {
  id: 'pins', name: 'Pins', line: 'A bed of square pins, pushed from below', loop: 12,
  params: [
    { id: 'fine', label: 'Columns', min: 5, max: 18, value: 10, ends: ['Chunky', 'Fine'] },
    { id: 'tall', label: 'Height', min: 0.05, max: 0.7, value: 0.36 },
    { id: 'shape', label: 'Relief', min: 0, max: 2, value: 0, step: 1, ends: ['Terrain', 'Ripple'] },
    { id: 'swell', label: 'Swell size', min: 0.4, max: 2, value: 1, ends: ['Broad', 'Busy'] },
    { id: 'depth', label: 'Face contrast', min: 0.2, max: 1.4, value: 0.85 },
    { id: 'steps', label: 'Terraces', min: 0, max: 1, value: 0, ends: ['Smooth', 'Stepped'] },
  ],
  grab: ['swell', 'tall'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.95 } },
  presets: [
    { name: 'Lava bed', seed: 4, palette: ['#1c0306', '#7d0f12', '#e23a10', '#ff8b2b', '#ffd68a'] },
    { name: 'Deep pool', seed: 15, palette: ['#020a26', '#0a3a9a', '#118fe0', '#54dcd6', '#eafff0'], params: { shape: 1, swell: 0.8 } },
    { name: 'Candy', seed: 43, palette: ['#3a0b6e', '#a21fc0', '#ff4f9e', '#ffa06b', '#fff0b8'], params: { shape: 2, fine: 8 } },
    { name: 'Chalk', seed: 30, palette: ['#8d93a8', '#b9bfd0', '#d8dce6', '#eef0f4', '#ffffff'], params: { fine: 9, tall: 0.42, depth: 1.2, shape: 1, swell: 0.7 } },
  ],
  build: ({ p, px, ext, th, orbit, motion, seed, k, ramp }) => {
    const go = travel(th, motion).toVar();
    const size = k.fine.mul(1.15).toVar();
    const A = k.tall.mul(k.fine).toVar();
    const height = Fn(([cell]: N[]) => {
      const q = cell.add(0.5).div(k.fine).toVar();
      const terrain = softNoise(vec3(q.mul(k.swell).mul(1.15).add(seed.xy).add(orbit.mul(0.18)), seed.z.add(orbit.x.mul(0.3)))).mul(0.62)
        .add(softNoise(vec3(q.mul(k.swell).mul(2.7).add(seed.yz), orbit.y.mul(0.3))).mul(0.24)).add(0.5);
      const ripple = cos(length(q).mul(k.swell).mul(5.2).sub(go)).mul(0.5).add(0.5);
      const waves = sin(q.x.mul(k.swell).mul(3.6).add(go)).add(sin(q.y.mul(k.swell).mul(3.6).sub(go).add(seed.x))).mul(0.25).add(0.5);
      const h = clamp(select(k.shape.lessThan(0.5), terrain, select(k.shape.lessThan(1.5), ripple, waves)), 0, 1).toVar();
      const n = mix(float(16), float(4), k.steps);
      h.assign(select(k.steps.greaterThan(0.04), floor(h.mul(n).add(0.5)).div(n), h));
      return h.mul(A).add(0.02);
    });
    const shade = Fn(([s]: N[]) => {
      // Orthographic view along (R·C, −S, R·C). The ray starts just above the tallest pin.
      const u = s.mul(size).toVar();
      const start = A.add(0.05).sub(A.mul(0.4)).sub(u.y.mul(C)).div(S).toVar();
      // Ground position where the ray crosses that plane.
      const across = vec2(u.x.mul(R), u.x.mul(-R));
      const along = u.y.mul(S).sub(start.mul(C)).mul(R);
      const g = across.add(along).toVar();
      const dir = C * R, fall = S;
      const cell = floor(g).toVar();
      const next = cell.add(1).sub(g).div(dir).toVar();
      const y0 = A.add(0.05).toVar();
      const t = float(0).toVar(), side = float(0).toVar(), h = float(0).toVar();
      Loop(44, () => {
        h.assign(height(cell));
        If(y0.sub(t.mul(fall)).lessThanEqual(h), () => { Break(); });
        const tn = min(next.x, next.y).toVar();
        If(y0.sub(tn.mul(fall)).lessThanEqual(h), () => { t.assign(y0.sub(h).div(fall)); side.assign(2); Break(); });
        t.assign(tn);
        If(next.x.lessThan(next.y), () => { next.x.addAssign(1 / dir); cell.x.addAssign(1); side.assign(0); })
          .Else(() => { next.y.addAssign(1 / dir); cell.y.addAssign(1); side.assign(1); });
      });
      const tone = h.sub(0.02).div(A).mul(0.74).add(0.2).toVar();
      const spot = g.add(t.mul(dir)).toVar();
      const y = y0.sub(t.mul(fall)).toVar();
      const f = abs(fract(spot).sub(0.5));
      const bevel = smoothstep(0.5, 0.43, max(f.x, f.y));
      const topCol = ramp(tone.add(0.06)).mul(bevel.mul(0.1).add(0.9)).add(ramp(1).mul(bevel.oneMinus()).mul(0.1));
      const down = clamp(h.sub(y).div(max(A.mul(0.5), 0.5)), 0, 1);
      const lit = ramp(tone.sub(k.depth.mul(0.17)));
      const dark = ramp(tone.sub(k.depth.mul(0.38))).mul(k.depth.mul(0.12).oneMinus());
      const wall = select(side.lessThan(0.5), lit, dark).mul(down.mul(0.42).oneMinus());
      return select(side.greaterThan(1.5), topCol, wall);
    });
    return fourTap((o) => shade(p.add(o)), px);
  },
};
