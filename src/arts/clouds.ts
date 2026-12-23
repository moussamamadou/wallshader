import { Break, Fn, If, Loop, clamp, cos, dot, exp, float, length, max, mix, normalize, pow, sin, smoothstep, sqrt, vec2, vec3, type N } from '../engine/tsl';
import { cells, fbm, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Banks of cumulus to the horizon, seen from above them. Every bank is heaped from round billows, lit from one side. */
export const clouds: ArtDef = {
  id: 'clouds', name: 'Clouds', line: 'Above the weather', loop: 24,
  params: [
    { id: 'banks', label: 'Banks', min: 3, max: 8, value: 6, step: 1 },
    { id: 'size', label: 'Billows', min: 0.5, max: 2, value: 1, ends: ['Small', 'Large'] },
    { id: 'heap', label: 'Height', min: 0.2, max: 1.8, value: 1, ends: ['Flat', 'Towering'] },
    { id: 'puff', label: 'Edges', min: 0, max: 1, value: 0.55, ends: ['Wispy', 'Full'] },
    { id: 'line', label: 'Skyline', min: -0.6, max: 1.3, value: 0.5, ends: ['Low', 'High'] },
    { id: 'haze', label: 'Haze', min: 0, max: 1, value: 0.5 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 0.9 },
  ],
  grab: ['light', 'line'],
  poses: { phone: { x: 0, y: -0.1, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'First light', seed: 3, palette: ['#3b3a78', '#8a6bb0', '#f29a9a', '#ffd0a8', '#fff6ea'] },
    { name: 'Noon', seed: 16, palette: ['#1c62b8', '#5d9fe0', '#a9cdf0', '#e4effa', '#ffffff'], params: { heap: 1.2 } },
    { name: 'Ember front', seed: 25, palette: ['#1d1030', '#5e2350', '#d8523f', '#ff9d4f', '#ffe9b8'], params: { line: 0.7 } },
    { name: 'Night flight', seed: 39, palette: ['#050a1f', '#16275a', '#3f63a8', '#93b4e6', '#eef4ff'], params: { haze: 0.35 } },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp, c }) => {
    const L = vec2(cos(k.light), sin(k.light)).toVar();
    const up = p.y.sub(k.line).toVar();
    const sky = mix(ramp(0.78), ramp(0.12), pow(clamp(up.mul(0.62).add(0.28), 0, 1), 0.75)).toVar();
    const sun = vec2(cos(k.light).mul(1.1), k.line.add(0.12));
    sky.addAssign(mix(c[3], c[4], 0.4).mul(exp(length(p.sub(sun).mul(vec2(0.7, 1.2))).mul(-2.2))).mul(0.42));
    const streak = fbm(3)(vec3(p.x.mul(0.7).add(seed.x), p.y.mul(3.2), seed.y.add(orbit.x.mul(0.15))));
    sky.assign(mix(sky, ramp(0.88), smoothstep(0.05, 0.9, streak).mul(0.3)));

    /** Height of the heaped billows at a point: three sizes, each a round dome. */
    const heap = Fn(([q, drift]: N[]) => {
      const a = cells(q, drift).z.toVar(), b = cells(q.mul(2.1).add(3.7), drift).z.toVar(), d = cells(q.mul(4.6).add(8.1), drift).z.toVar();
      const dome = (x: N) => sqrt(max(float(1).sub(x.mul(x).mul(1.15)), 0));
      return dome(a).mul(0.58).add(dome(b).mul(0.28)).add(dome(d).mul(0.14));
    }).setLayout({ name: 'heap', type: 'float', inputs: [{ name: 'q', type: 'vec2' }, { name: 'drift', type: 'vec2' }] });
    const fine = fbm(3);

    const col = sky.toVar();
    // Far banks first. Each nearer one is larger, lower and clearer.
    Loop({ start: 0, end: 8, type: 'int', condition: '<' }, ({ i }: N) => {
      If(float(i).greaterThanEqual(k.banks), () => { Break(); });
      const f = float(i).div(k.banks.sub(1)).toVar(); // 0 at the horizon, 1 nearest
      const scale = mix(float(4.2), float(0.95), sqrt(f)).div(k.size).toVar();
      const base = k.line.sub(pow(f, 1.25).mul(k.line.add(0.75))).toVar();
      const sway = sin(th.add(f.mul(5))).mul(0.05).mul(motion);
      const q = vec2(p.x.add(sway), p.y.sub(base)).mul(scale).add(vec2(float(i).mul(7.31).add(seed.x), 0)).toVar();
      const o = seed.z.add(float(i).mul(3.1));
      const roll = noise(vec3(q.x.mul(0.42), o, orbit.x.mul(0.22))).mul(0.95).add(noise(vec3(q.x.mul(1.1), o.add(5), orbit.y.mul(0.22))).mul(0.42)).mul(k.heap).toVar();
      const depth = roll.sub(q.y).toVar(); // below the bank's top line
      If(depth.greaterThan(-1.3), () => {
        const at = q.add(vec2(0, seed.y)).toVar(), drift = orbit.mul(0.16);
        const h = heap(at, drift).toVar();
        const wisp = fine(vec3(at.mul(2.4), orbit.y.mul(0.2).add(o))).mul(mix(float(0.34), float(0.1), k.puff)).toVar();
        const body = depth.add(h.mul(0.95)).sub(0.42).add(wisp).toVar();
        const edge = mix(float(0.5), float(0.1), k.puff).add(px.mul(scale).mul(2));
        const cover = smoothstep(0, edge, body).toVar();
        // Lit where the heap falls away toward the light.
        const h2 = heap(at.add(L.mul(0.17)), drift);
        const lit = clamp(h.sub(h2).mul(2.6).add(0.5).add(wisp.mul(0.4)), 0, 1).toVar();
        const low = smoothstep(-0.2, 1.5, depth);
        const tone = lit.mul(0.5).add(0.46).add(h.sub(0.6).mul(0.3)).sub(low.mul(0.52)).add(smoothstep(0.6, 0, body).mul(0.16)).toVar();
        const cloud = ramp(clamp(tone, 0.06, 1)).toVar();
        // Air between the viewer and the bank.
        const air = mix(sky, ramp(0.8), 0.45);
        cloud.assign(mix(cloud, air, float(1).sub(f).mul(k.haze).mul(0.85).add(low.mul(k.haze).mul(0.16))));
        col.assign(mix(col, cloud, cover));
      });
    });
    return col.mul(float(1).add(dot(normalize(vec3(p, 2)).xy, L).mul(0.05)));
  },
};
