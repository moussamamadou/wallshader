import { Fn, abs, atan, clamp, dot, float, floor, length, max, min, mix, mod, select, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { fourTap, hash21, softNoise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** ShaderPaper's Isometric Cubes: the tumbling-blocks quilt. Every face takes its tone from one moving light. */
export const cubes: ArtDef = {
  id: 'cubes', name: 'Cubes', line: 'Tumbling blocks, in or out as you look', loop: 12,
  params: [
    { id: 'count', label: 'Cubes', min: 2.5, max: 12, value: 5, ends: ['Large', 'Small'] },
    { id: 'depth', label: 'Face contrast', min: 0.3, max: 1.5, value: 1 },
    { id: 'drift', label: 'Light pools', min: 0, max: 1.5, value: 0.9 },
    { id: 'scatter', label: 'Scatter', min: 0, max: 1, value: 0.35 },
    { id: 'round', label: 'Edge light', min: 0, max: 1.4, value: 0.5 },
    { id: 'shade', label: 'Corner shade', min: 0, max: 1.4, value: 0.7 },
  ],
  grab: ['drift', 'depth'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Harbour', seed: 42, palette: ['#04102c', '#0b3f8c', '#1a8fd0', '#5cd6dc', '#ffe9ad'] },
    { name: 'Tangerine', seed: 67, palette: ['#3a0512', '#b3192c', '#ff5a24', '#ffa647', '#ffe8b5'], params: { count: 4 } },
    { name: 'Disco', seed: 21, palette: ['#120436', '#4a1bd0', '#e02fc4', '#ff7d7a', '#ffe08a'], params: { scatter: 0.85, count: 6.5 } },
    { name: 'Porcelain', seed: 65, palette: ['#7f94b8', '#aebfd8', '#d2dcea', '#ebf0f6', '#ffffff'], params: { depth: 0.8, scatter: 0.12, count: 4 } },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const n = k.count.mul(0.5).toVar();
    const cell = Fn(([s]: N[]) => {
      const u = s.mul(n).toVar();
      const g = vec2(1, Math.sqrt(3));
      const a = mod(u, g).sub(g.mul(0.5)).toVar(), b = mod(u.sub(g.mul(0.5)), g).sub(g.mul(0.5)).toVar();
      const v = select(dot(a, a).lessThan(dot(b, b)), a, b).toVar();
      const id = u.sub(v).toVar();
      const at = id.div(n).toVar();
      const deg = atan(v.y, v.x).mul(180 / Math.PI).toVar();
      const top = deg.greaterThanEqual(30).and(deg.lessThan(150));
      const left = deg.greaterThanEqual(150).or(deg.lessThan(-90));
      const own = hash21(floor(id.mul(2).add(0.5)).add(400)).toVar();
      const pool = softNoise(vec3(at.mul(0.85).add(seed.xy).add(orbit.mul(0.22)), seed.z)).mul(0.5).toVar();
      const beat = sin(own.mul(6.283).add(go)).mul(0.5).mul(own.mul(0.5).add(0.5));
      const base = float(0.5).add(pool.mul(k.drift)).add(own.sub(0.5).mul(0.55).add(beat.mul(0.25)).mul(k.scatter)).toVar();
      const face = select(top, float(0.27), select(left, float(-0.06), float(-0.36)));
      const tone = clamp(base.add(face.mul(k.depth)), 0.02, 1).toVar();
      const col = ramp(tone).toVar();
      // Shade gathers toward the corner where three faces meet the block below.
      const r = length(v).mul(1.73).toVar();
      const fall = select(top, r.mul(-0.1).add(1.05), mix(float(1.1), float(0.72), smoothstep(0.15, -0.62, v.y)));
      col.mulAssign(mix(float(1), fall, k.shade));
      const hx = max(dot(abs(v), vec2(0.5, Math.sqrt(3) / 2)), abs(v.x));
      const spoke = (deg0: number) => { const t = (deg0 * Math.PI) / 180, d = vec2(Math.cos(t), Math.sin(t)); return select(dot(v, d).greaterThan(0), abs(v.x.mul(d.y).sub(v.y.mul(d.x))), length(v)); };
      const e = min(min(spoke(30), spoke(150)), spoke(270)).toVar();
      col.addAssign(ramp(tone.add(0.35)).mul(smoothstep(0.022, 0.004, e)).mul(0.5).mul(k.round));
      col.mulAssign(smoothstep(0.02, 0, float(0.5).sub(hx)).mul(0.22).mul(k.round).oneMinus());
      return col;
    });
    return fourTap((o) => cell(p.add(o)), px);
  },
};
