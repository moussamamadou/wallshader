import { Fn, abs, clamp, cos, dot, exp, float, floor, fract, instanceIndex, max, min, mix, positionGeometry, select, sin, smoothstep, varying, vec2, vec3, type N } from '../engine/tsl';
import { hash21, luma, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Directions, frequencies and phases of the swell. Whole-number harmonics keep the loop exact. */
const WAVES = Array.from({ length: 9 }, (_, i) => {
  const a = i * 2.39996 + 0.4;
  return { dx: Math.cos(a), dy: Math.sin(a), f: 2.1 * 1.28 ** (i * 0.8), a: 0.34 / 1.16 ** (i * 0.8), h: i % 2 ? -1 : 1, o: i * 1.7 };
});

/** Slope of the water surface, analytically. */
const slope = (q: N, k: Record<string, N>, th: N, motion: N, seed: N): N => {
  const w = q.add(vec2(sin(q.y.mul(0.8).add(seed.x)), sin(q.x.mul(0.7).add(seed.y))).mul(0.75)).toVar();
  const g = vec2(0).toVar();
  for (const v of WAVES) {
    const f = float(v.f).mul(k.scale);
    const ph = w.x.mul(v.dx).add(w.y.mul(v.dy)).mul(f).add(seed.z.mul(v.f)).add(v.o).add(sin(th.mul(v.h).add(v.o)).mul(motion).mul(0.85));
    g.addAssign(vec2(v.dx, v.dy).mul(cos(ph)).mul(v.a));
  }
  return g;
};

/**
 * Light traced, not painted: a dense mesh of sunbeams is refracted through the surface and
 * landed on the pool floor. Where the mesh folds over itself, light piles up. Red, green and
 * blue travel slightly different depths, which gives the fringes.
 */
export const caustics: ArtDef = {
  id: 'caustics', name: 'Caustics', line: 'Midday sun on a pool floor', loop: 12,
  params: [
    { id: 'scale', label: 'Swell size', min: 0.6, max: 2.4, value: 1.25, ends: ['Wide', 'Choppy'] },
    { id: 'depth', label: 'Focus', min: 0.1, max: 1, value: 0.36, ends: ['Shallow', 'Deep'] },
    { id: 'split', label: 'Prism', min: 0, max: 1, value: 0.4 },
    { id: 'sun', label: 'Sun', min: 0.3, max: 1.8, value: 1 },
    { id: 'tiles', label: 'Tiles', min: 0, max: 1, value: 0 },
    { id: 'fall', label: 'Deep end', min: 0, max: 1, value: 0.55 },
    { id: 'light', label: 'Slope angle', min: -3.14, max: 3.14, value: -1.2 },
  ],
  grab: ['light', 'depth'],
  poses: { phone: { x: 0, y: 0, zoom: 0.95 }, desktop: { x: 0, y: 0, zoom: 0.85 } },
  presets: [
    { name: 'Lido', seed: 4, palette: ['#003a6b', '#0077b8', '#18b7d9', '#8cecea', '#ffffff'] },
    { name: 'Hockney', seed: 11, palette: ['#0a4fb0', '#1e8ae0', '#46c2ee', '#b8f0ee', '#fffdf2'], params: { tiles: 0.8, depth: 0.24, fall: 0.3 } },
    { name: 'Sundown swim', seed: 19, palette: ['#3a0d5c', '#c02a72', '#ff6b4a', '#ffc27a', '#fffbe8'], params: { split: 0.6 } },
    { name: 'Grotto', seed: 26, palette: ['#00100f', '#00463f', '#0a9a72', '#9af2a0', '#fbffe0'], params: { depth: 0.4, sun: 1.3, fall: 0.8 } },
  ],
  pre: {
    cells: 420, instances: 3,
    build: ({ k, th, motion, seed, project, unproject }) => {
      const ch = float(instanceIndex);
      const q = unproject(positionGeometry.xy);
      const depth = k.depth.mul(ch.sub(1).mul(k.split).mul(0.16).add(1)).div(k.scale);
      const e = 0.006;
      const vert = Fn(() => {
        const s0 = slope(q, k, th, motion, seed);
        const sx = slope(q.add(vec2(e, 0)), k, th, motion, seed).sub(s0).div(e).mul(depth);
        const sy = slope(q.add(vec2(0, e)), k, th, motion, seed).sub(s0).div(e).mul(depth);
        const det = sx.x.add(1).mul(sy.y.add(1)).sub(sx.y.mul(sy.x));
        return vec3(q.add(s0.mul(depth)), det);
      })().toVar();
      const det = varying(vert.z);
      const flux = min(float(1).div(max(abs(det), 0.05)), 8);
      const id = varying(ch);
      const mask = select(id.lessThan(0.5), vec3(1, 0, 0), select(id.lessThan(1.5), vec3(0, 1, 0), vec3(0, 0, 1)));
      return { position: project(vert.xy), color: mask.mul(flux) };
    },
  },
  build: ({ p, s, ext, k, th, motion, seed, ramp, c, pre }) => {
    const l = luma(pre.rgb).toVar();
    // Ease the primaries toward white: a sliver lit by one channel alone reads as an error, not a prism.
    const I = mix(vec3(l), pre.rgb, 0.6).toVar();
    // The floor is seen through the same surface that bent the light.
    const look = slope(p, k, th, motion, seed).mul(0.055);
    const f = rot2(p.add(look), -0.32).mul(2.1).toVar();
    const cell = abs(fract(f).sub(0.5));
    const grout = smoothstep(0.455, 0.475, max(cell.x, cell.y)).mul(k.tiles);
    const tileTone = hash21(floor(f).add(seed.xy.floor())).sub(0.5).mul(0.16).mul(k.tiles);
    const away = dot(s.div(ext), vec2(cos(k.light), sin(k.light))).mul(0.5).add(0.5);
    const deep = smoothstep(0.1, 1, away).mul(k.fall).toVar();
    const base = float(0.52).sub(deep.mul(0.4)).add(noise(vec3(p.mul(0.5), seed.x)).mul(0.1)).add(tileTone).toVar();
    const body = ramp(base).mul(float(0.72).sub(deep.mul(0.25))).toVar();
    body.assign(mix(body, ramp(base.add(0.3)), grout.mul(0.6)));
    // Light on the floor takes the water's colour until it is bright enough to burn white.
    const hot = I.sub(0.75).max(0).mul(k.sun).mul(float(1).sub(deep.mul(0.55)));
    const col = body.mul(float(0.74).add(I.mul(0.42).mul(k.sun))).toVar();
    col.addAssign(mix(c[3], c[4], clamp(l.mul(0.28), 0, 1)).mul(hot).mul(0.34));
    col.addAssign(c[4].mul(exp(away.mul(-4.5))).mul(0.16));
    return col;
  },
};
