import { Break, Fn, If, Loop, abs, clamp, cos, dot, exp, float, length, max, mix, normalize, pow, sin, sqrt, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { fbm, noise, softNoise, stars } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Marched terrain with wind-sharpened crests: long windward slopes, steep slip faces, true cast shadows. */
export const dunes: ArtDef = {
  id: 'dunes', name: 'Dunes', line: 'Wind-cut sand at the last hour', loop: 20,
  params: [
    { id: 'height', label: 'Height', min: 0.2, max: 1.4, value: 0.8 },
    { id: 'wind', label: 'Wind', min: 0, max: 1.5, value: 0.8, ends: ['Straight', 'Winding'] },
    { id: 'crest', label: 'Crest', min: 0, max: 1, value: 0.8, ends: ['Worn', 'Sharp'] },
    { id: 'ripple', label: 'Ripples', min: 0, max: 1, value: 0.45 },
    { id: 'haze', label: 'Haze', min: 0, max: 1, value: 0.5 },
    { id: 'low', label: 'Sun height', min: 0.06, max: 0.9, value: 0.3, ends: ['Dusk', 'Noon'] },
    { id: 'light', label: 'Sun bearing', min: -3.14, max: 3.14, value: -0.6 },
  ],
  grab: ['light', 'low'],
  poses: { phone: { x: 0, y: -0.55, zoom: 1 }, desktop: { x: 0, y: -0.02, zoom: 0.9 }, ultrawide: { x: 0, y: 0.05, zoom: 0.95 } },
  presets: [
    { name: 'Last hour', seed: 7, palette: ['#2c0f4a', '#a3265f', '#ff6a3d', '#ffb469', '#ffe9c9'] },
    { name: 'White sands', seed: 15, palette: ['#3b4a80', '#8296cf', '#d9c8dc', '#ffdcc8', '#fff9f0'], params: { ripple: 0.7, low: 0.36 } },
    { name: 'Oxide', seed: 20, palette: ['#1a0406', '#7d1410', '#e23f14', '#ff8f3a', '#ffd9a0'], params: { height: 1.05, low: 0.2 } },
    { name: 'Moonfield', seed: 34, palette: ['#02040f', '#10205c', '#3a62c4', '#9dc0ff', '#f4f8ff'], params: { haze: 0.35, low: 0.34 } },
  ],
  build: ({ p, s, th, orbit, motion, seed, k, ramp, c }) => {
    const ground = Fn(([q]: N[]) => {
      const w = softNoise(vec3(q.mul(vec2(0.14, 0.2)).add(seed.xy), 1.3)).toVar();
      const w2 = softNoise(vec3(q.mul(0.45).add(seed.yz), 7.7)).toVar();
      // Crests run away from the viewer and meander, so their S-curves lead the eye in.
      const v = q.x.mul(0.62).add(q.y.mul(0.17)).add(w.mul(2.6).add(w2.mul(0.5)).add(sin(q.y.mul(0.62).add(seed.x)).mul(0.5)).mul(k.wind)).toVar();
      const ridge = (t: N, sharp: N) => {
        const m = abs(sin(t)); // pinched where it reaches zero
        const worn = mix(sqrt(m.mul(m).add(0.05)), m, sharp);
        return pow(clamp(float(1).sub(worn), 0, 1), 1.18);
      };
      const amp = softNoise(vec3(q.mul(0.16).add(seed.zx), 5.1)).mul(0.62).add(0.92);
      const big = ridge(v, k.crest).mul(amp).mul(1.75);
      const small = ridge(v.mul(1.7).add(q.y.mul(0.8)).add(w2.mul(1.2)).add(1.1), k.crest).mul(0.34);
      return max(big, small.add(big.mul(0.35))).add(w.mul(0.25)).mul(k.height);
    });
    const ro = vec3(seed.z.mul(0.3), 2.35, 0).toVar();
    const rd = normalize(vec3(p.x.mul(0.42), p.y.mul(0.42).add(-0.06), 1)).toVar();
    const az = k.light.add(sin(th).mul(0.32).mul(motion)).toVar();
    const L = normalize(vec3(cos(az), k.low, sin(az).mul(0.75).add(0.2))).toVar();

    const t = float(1).toVar();
    const hit = float(0).toVar();
    Loop(110, () => {
      const q = ro.add(rd.mul(t));
      const d = q.y.sub(ground(q.xz)).toVar();
      If(d.lessThan(t.mul(0.0008)), () => { hit.assign(1); Break(); });
      t.addAssign(max(d.mul(0.46), t.mul(0.0025)));
      If(t.greaterThan(46), () => { Break(); });
    });
    // Sky
    const up = clamp(rd.y.add(0.03).mul(1.35), 0, 1).toVar();
    const sky = ramp(mix(float(0.86), float(0.1), pow(up, 0.6))).toVar();
    sky.assign(mix(sky, mix(c[2], c[3], 0.5), exp(up.mul(-6)).mul(0.35)));
    const sunDir = normalize(vec3(sin(k.light).mul(0.12).add(0.1), k.low.mul(0.42).add(0.05), 1));
    const sd = length(rd.xy.div(rd.z).sub(sunDir.xy.div(sunDir.z))).toVar();
    sky.addAssign(c[4].mul(smoothstep(0.052, 0.0495, sd)).mul(0.9));
    sky.addAssign(mix(c[3], c[4], 0.5).mul(exp(sd.mul(-7))).mul(0.4));
    sky.addAssign(vec3(1).mul(stars(p.add(seed.xy), 9, 0.05, 0.3)).mul(smoothstep(0.35, 0.02, dot(sky, vec3(0.33)))).mul(0.8));
    sky.addAssign(noise(vec3(p.x.mul(0.5).add(orbit.x.mul(0.3)), p.y.mul(3.5), seed.y.add(orbit.y.mul(0.3)))).mul(0.05).mul(smoothstep(0.5, 0, up)));

    const q = ro.add(rd.mul(t)).toVar();
    const e = max(t.mul(0.0016), 0.004).toVar();
    const h = ground(q.xz).toVar();
    const nx = ground(q.xz.add(vec2(e, 0))).sub(h).div(e).toVar(), nz = ground(q.xz.add(vec2(0, e))).sub(h).div(e).toVar();
    // Ripples run across the wind and fade before they can alias.
    const rp = q.x.mul(9).add(q.z.mul(21)).add(noise(vec3(q.xz.mul(1.4), 2)).mul(7)).add(th).toVar();
    const near = smoothstep(9, 2.4, t).mul(k.ripple);
    const rip = cos(rp).mul(near).mul(0.17).mul(smoothstep(0.9, 0.2, abs(nz)));
    const grainy = fbm(2)(vec3(q.xz.mul(70), 1)).mul(0.05).mul(smoothstep(8, 2, t));
    const n = normalize(vec3(nx.negate().sub(rip.mul(0.4)), 1, nz.negate().sub(rip).add(grainy))).toVar();

    const sh = float(1).toVar();
    const ts = float(0.05).toVar();
    Loop(26, () => {
      const r = q.add(L.mul(ts));
      const d = r.y.sub(ground(r.xz));
      sh.assign(sh.min(d.mul(13).div(ts)));
      ts.addAssign(clamp(d.mul(0.7), 0.04, 0.5));
      If(sh.lessThan(0.001), () => { Break(); });
    });
    sh.assign(smoothstep(0, 1, clamp(sh, 0, 1)));
    const diff = clamp(dot(n, L).mul(1.1), 0, 1).mul(sh).toVar();
    const bounce = clamp(n.y.mul(0.5).add(0.5), 0, 1);
    const tone = diff.mul(0.72).add(bounce.mul(0.1)).add(0.05);
    const sand = ramp(tone.mul(0.95).add(0.04)).mul(diff.mul(0.35).add(0.75)).toVar();
    sand.addAssign(c[1].mul(float(1).sub(diff)).mul(bounce).mul(0.14));
    sand.addAssign(c[4].mul(pow(max(dot(normalize(L.sub(rd)), n), 0), 22)).mul(sh).mul(0.12));
    const fog = float(1).sub(exp(t.mul(t).mul(k.haze).mul(-0.0034))).toVar();
    const air = mix(mix(c[2], c[3], 0.65), mix(c[3], c[4], 0.35), 0.4);
    sand.assign(mix(sand, air, clamp(fog, 0, 0.94)));
    return mix(sky, sand, hit).mul(float(1).sub(length(s).mul(0.02)));
  },
};
