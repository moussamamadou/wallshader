import { Fn, abs, atan, clamp, cos, dot, exp, float, length, max, mix, normalize, pow, reflect, sin, smoothstep, sqrt, vec2, vec3, type N } from '../engine/tsl';
import { fbm, noise, rot2, softNoise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * Thin-film interference. Reflectance is summed over seven wavelengths and weighted to RGB, so
 * the colours come from film thickness and viewing angle; the palette only tints the room.
 */
const film = Fn(([nm, cosT]: N[]) => {
  const sum = vec3(0).toVar();
  const bands: [number, number, number, number][] = [
    [420, 0.17, 0.0, 0.62], [460, 0.05, 0.05, 0.9], [500, 0.0, 0.38, 0.4], [540, 0.05, 0.86, 0.06],
    [580, 0.62, 0.7, 0], [620, 0.98, 0.18, 0], [660, 0.5, 0.0, 0],
  ];
  for (const [w, r, g, b] of bands) {
    const phase = nm.mul(cosT).mul((4 * Math.PI) / w);
    sum.addAssign(vec3(r, g, b).mul(float(0.5).sub(cos(phase).mul(0.5))));
  }
  return sum.mul(vec3(0.44, 0.47, 0.52));
});

export const nacre: ArtDef = {
  id: 'nacre', name: 'Nacre', line: 'A soap film, seconds before it goes', loop: 18,
  params: [
    { id: 'size', label: 'Bubble', min: 0.4, max: 1.7, value: 0.98 },
    { id: 'film', label: 'Film', min: 0.2, max: 1.8, value: 0.85, ends: ['Thin', 'Thick'] },
    { id: 'swirl', label: 'Swirl', min: 0, max: 1.6, value: 0.8 },
    { id: 'drain', label: 'Drain', min: 0, max: 1.4, value: 0.65 },
    { id: 'gloss', label: 'Window light', min: 0, max: 1.4, value: 0.8 },
    { id: 'vivid', label: 'Vividness', min: 0.2, max: 1.6, value: 1.1 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'film'],
  poses: { phone: { x: 0, y: -0.42, zoom: 1 }, desktop: { x: 0.45, y: 0, zoom: 0.92 }, ultrawide: { x: 1.1, y: 0, zoom: 0.95 } },
  presets: [
    { name: 'Midnight', seed: 9, palette: ['#04030a', '#141034', '#4a2f9e', '#b7a4ff', '#ffffff'] },
    { name: 'Peach room', seed: 14, palette: ['#ff8a5c', '#ffae86', '#ffcfae', '#ffe6d2', '#fffaf3'], params: { film: 0.72, vivid: 1.6 } },
    { name: 'Oil', seed: 24, palette: ['#020203', '#101418', '#39424c', '#aab4c0', '#ffffff'], params: { size: 1.3, swirl: 1.4, film: 1.15 } },
    { name: 'Lilac', seed: 37, palette: ['#7d6bd6', '#a794ea', '#cdbdf6', '#ebe2ff', '#ffffff'], params: { film: 0.8, swirl: 1.1, vivid: 1.6 } },
  ],
  build: ({ p, s, ext, orbit, seed, k, ramp, c }) => {
    const wob = sin(atan(p.y, p.x).mul(2).add(orbit.x.mul(0.8))).mul(0.006).mul(orbit.y.abs().add(0.4));
    const q = p.div(k.size.mul(wob.add(1))).toVar();
    const r2 = dot(q, q).toVar();
    const r = sqrt(r2).toVar();
    const z = sqrt(max(float(1).sub(r2), 0)).toVar();
    const bright = smoothstep(0.12, 0.6, dot(c[1], vec3(0.33))).toVar();

    const up = s.y.div(ext.y).mul(0.5).add(0.5);
    const back = mix(c[0], c[1], smoothstep(0, 1, up.oneMinus().mul(0.8).add(noise(vec3(p.mul(0.4), seed.x)).mul(0.25)))).toVar();
    back.assign(mix(back, ramp(mix(float(0.2), float(0.72), up.oneMinus())), bright));
    back.addAssign(c[2].mul(exp(length(p.sub(vec2(cos(k.light), sin(k.light)).mul(-0.7))).mul(-1.5))).mul(mix(float(0.42), float(0.0), bright)));

    // Two walls of the bubble, front then back, each with its own flow of film.
    const wall = Fn(([n, o]: N[]) => {
      const v = rot2(n.xy, o.mul(0.9).add(0.35)).toVar();
      const w1 = vec2(noise(vec3(v.mul(1.1).add(seed.xy), o.add(orbit.x.mul(0.16)))), noise(vec3(v.mul(1.1).add(seed.yz), o.add(orbit.y.mul(0.16))))).toVar();
      const w2 = v.add(w1.mul(k.swirl).mul(1.3)).toVar();
      const w3 = vec2(noise(vec3(w2.mul(1.9).add(seed.zx), o)), noise(vec3(w2.mul(1.9).add(5.2), o.add(3)))).toVar();
      const curl = noise(vec3(w2.add(w3.mul(k.swirl).mul(0.55)).mul(vec2(1.5, 3.4)), o.add(orbit.y.mul(0.12)))).toVar();
      const fine = fbm(3)(vec3(w2.add(w3.mul(k.swirl)).mul(vec2(3, 9)), o)).mul(0.09);
      // Gravity thins the top until it goes black, exactly like a real film.
      const th = float(430).mul(k.film).mul(float(1).sub(n.y.mul(k.drain).mul(0.72))).add(curl.add(fine).mul(230).mul(k.film));
      const cosT = sqrt(max(float(1).sub(float(1).sub(n.z.mul(n.z)).div(1.77)), 0.02));
      return film(max(th, 8), cosT);
    });
    const nf = vec3(q, z).toVar();
    const fres = pow(float(1).sub(z), 3).mul(0.85).add(0.15).toVar();
    const front = wall(nf, float(0)).toVar();
    const rear = wall(vec3(q.mul(vec2(-0.92, 0.92)), z), float(4)).toVar();

    const L = vec3(cos(k.light).mul(0.62), sin(k.light).mul(0.62), 0.55).normalize();
    const windowAt = (n: N, l: N, size: number, sharp: number) => {
      const R = reflect(vec3(0, 0, -1), n);
      const a = normalize(vec3(l.y, l.x.negate(), 0)), b = normalize(vec3(l.x.mul(l.z), l.y.mul(l.z), l.z.mul(l.z).sub(1)).negate());
      const u = dot(R, a), v = dot(R, b);
      const pane = smoothstep(size + sharp, size, abs(u)).mul(smoothstep(size * 0.8 + sharp, size * 0.8, abs(v))).mul(smoothstep(0, 0.2, dot(R, l)));
      return pane.mul(smoothstep(-1.1, 1.1, u.div(size)).mul(0.8).add(0.2));
    };
    const shine = windowAt(nf, L, 0.34, 0.05).add(windowAt(vec3(q.negate(), z), L, 0.2, 0.1).mul(0.35)).toVar();
    const hot = pow(max(dot(reflect(vec3(0, 0, -1), nf), L), 0), 20);
    const lit = dot(nf, L).mul(0.5).add(0.5);
    const colour = front.mul(fres.mul(1.5).add(0.16)).mul(mix(float(0.55), float(1.25), lit)).add(rear.mul(fres.mul(0.8).add(0.06)).mul(0.6)).toVar();
    const g = dot(colour, vec3(0.3, 0.55, 0.15));
    colour.assign(max(mix(vec3(g), colour, k.vivid), 0));

    // On dark rooms the film adds light; on bright ones it also takes some away.
    const through = back.mul(mix(vec3(1), vec3(1).sub(clamp(front.mul(2.4).mul(fres.add(0.6)), 0, 0.94)), bright)).mul(mix(float(0.86), float(1), z)).toVar();
    const body = through.add(colour.mul(mix(float(1.35), float(1.25), bright))).toVar();
    body.addAssign(vec3(1).mul(shine).mul(0.6).mul(k.gloss).mul(front.mul(0.7).add(0.45)));
    body.addAssign(c[4].mul(hot).mul(0.16).mul(k.gloss));
    const rim = smoothstep(0.955, 0.995, r).mul(smoothstep(1.0, 0.995, r));
    body.addAssign(front.add(0.1).mul(rim).mul(0.8));
    const halo = exp(max(r.sub(1), 0).mul(-9)).mul(0.07);
    back.addAssign(c[3].mul(halo).mul(float(1).sub(bright)));
    const lens = softNoise(vec3(p.mul(2), 1)).mul(0.01);
    return mix(body, back.add(lens.mul(c[1])), smoothstep(0.9965, 1.0005, r));
  },
};
