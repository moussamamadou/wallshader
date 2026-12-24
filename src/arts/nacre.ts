import {
  Fn,
  clamp,
  cos,
  dot,
  float,
  max,
  mix,
  normalize,
  pow,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { fbm, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * Thin-film interference. Reflectance is summed over seven wavelengths and weighted to RGB, so
 * the colours come from film thickness and viewing angle; the palette only tints the room.
 */
const film = Fn(([nm, cosT]: N[]) => {
  const sum = vec3(0).toVar();
  const bands: [number, number, number, number][] = [
    [420, 0.17, 0.0, 0.62],
    [460, 0.05, 0.05, 0.9],
    [500, 0.0, 0.38, 0.4],
    [540, 0.05, 0.86, 0.06],
    [580, 0.62, 0.7, 0],
    [620, 0.98, 0.18, 0],
    [660, 0.5, 0.0, 0],
  ];
  for (const [w, r, g, b] of bands) {
    const phase = nm.mul(cosT).mul((4 * Math.PI) / w);
    sum.addAssign(vec3(r, g, b).mul(float(0.5).sub(cos(phase).mul(0.5))));
  }
  return sum.mul(vec3(0.44, 0.47, 0.52));
});

export const nacre: ArtDef = {
  id: 'nacre',
  name: 'Nacre',
  line: 'A soap film, seconds before it goes',
  loop: 18,
  params: [
    { id: 'size', label: 'Scale', min: 0.4, max: 1.7, value: 0.98, ends: ['Fine', 'Broad'] },
    { id: 'film', label: 'Film', min: 0.2, max: 1.8, value: 0.85, ends: ['Thin', 'Thick'] },
    { id: 'swirl', label: 'Swirl', min: 0, max: 1.6, value: 0.8 },
    { id: 'drain', label: 'Drain', min: 0, max: 1.4, value: 0.65 },
    { id: 'gloss', label: 'Sheen', min: 0, max: 1.4, value: 0.8 },
    { id: 'vivid', label: 'Vividness', min: 0.2, max: 1.6, value: 1.1 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'film'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.95 } },
  presets: [
    { name: 'Midnight', seed: 9, palette: ['#04030a', '#141034', '#4a2f9e', '#b7a4ff', '#ffffff'] },
    {
      name: 'Petrol',
      seed: 14,
      palette: ['#02040f', '#06205a', '#0a5bd6', '#7fd0ff', '#ffffff'],
      params: { film: 0.72, vivid: 1.6 },
    },
    {
      name: 'Oil',
      seed: 24,
      palette: ['#020203', '#101418', '#39424c', '#aab4c0', '#ffffff'],
      params: { size: 1.3, swirl: 1.4, film: 1.15 },
    },
    {
      name: 'Ultraviolet',
      seed: 37,
      palette: ['#0a0118', '#3d0a7a', '#b01fd6', '#ff9ad6', '#ffffff'],
      params: { film: 1.3, swirl: 1.1, vivid: 1.6 },
    },
  ],
  build: ({ p, s, ext, orbit, seed, k, ramp, c }) => {
    const bright = smoothstep(0.12, 0.6, dot(c[1], vec3(0.33))).toVar();
    // The film hangs in slow folds, so it is never seen square on everywhere at once.
    const at = p.mul(0.62).div(k.size).toVar();
    const sag = Fn(([v]: N[]) =>
      noise(vec3(v.mul(0.95).add(seed.xy), seed.z.add(orbit.x.mul(0.2)))).add(
        noise(vec3(v.mul(vec2(2.3, 1.5)).add(seed.zx), orbit.y.mul(0.2))).mul(0.3),
      ),
    );
    const e = 0.02,
      s0 = sag(at).toVar();
    const n = normalize(vec3(s0.sub(sag(at.add(vec2(e, 0)))), s0.sub(sag(at.add(vec2(0, e)))), e * 1.5)).toVar();
    const up = s.y.div(ext.y).mul(0.5).add(0.5);
    const back = mix(c[0], c[1], smoothstep(0, 1, up.oneMinus().mul(0.8).add(s0.mul(0.25)))).toVar();
    back.assign(mix(back, ramp(mix(float(0.2), float(0.72), up.oneMinus())), bright));

    // Front and back of the film, each with its own flow.
    const wall = Fn(([m, tall, o]: N[]) => {
      const v = rot2(m, o.mul(0.9).add(0.35)).toVar();
      const w1 = vec2(
        noise(vec3(v.mul(1.1).add(seed.xy), o.add(orbit.x.mul(0.16)))),
        noise(vec3(v.mul(1.1).add(seed.yz), o.add(orbit.y.mul(0.16)))),
      ).toVar();
      const w2 = v.add(w1.mul(k.swirl).mul(1.3)).toVar();
      const w3 = vec2(noise(vec3(w2.mul(1.9).add(seed.zx), o)), noise(vec3(w2.mul(1.9).add(5.2), o.add(3)))).toVar();
      const curl = noise(vec3(w2.add(w3.mul(k.swirl).mul(0.55)).mul(vec2(1.5, 3.4)), o.add(orbit.y.mul(0.12)))).toVar();
      const fine = fbm(3)(vec3(w2.add(w3.mul(k.swirl)).mul(vec2(3, 9)), o)).mul(0.09);
      // Gravity thins the top, exactly as in a real film.
      const th = float(430)
        .mul(k.film)
        .mul(float(1.08).sub(tall.mul(k.drain).mul(0.42)))
        .add(curl.add(fine).mul(230).mul(k.film));
      const cosT = sqrt(max(float(1).sub(float(1).sub(n.z.mul(n.z)).div(1.77)), 0.02));
      return film(max(th, 8), cosT);
    });
    const tall = clamp(up.mul(2).sub(1), -1, 1);
    const front = wall(at, tall, float(0)).toVar();
    const rear = wall(at.mul(vec2(-0.92, 0.92)), tall, float(4)).toVar();
    const steep = float(1).sub(n.z).toVar();
    const L = normalize(vec3(cos(k.light).mul(0.75), sin(k.light).mul(0.75), 0.62)).toVar();
    const lit = clamp(dot(n, L), 0, 1).toVar();
    const colour = front
      .mul(steep.mul(0.9).add(0.52))
      .mul(mix(float(0.24), float(1.36), lit))
      .add(rear.mul(steep.mul(0.5).add(0.16)))
      .toVar();
    const g = dot(colour, vec3(0.3, 0.55, 0.15));
    colour.assign(max(mix(vec3(g), colour, k.vivid), 0));

    // On dark rooms the film adds light; on bright ones it also takes some away.
    const through = back.mul(mix(vec3(1), vec3(1).sub(clamp(front.mul(1.7), 0, 0.9)), bright)).toVar();
    const body = through.add(colour.mul(mix(float(1.08), float(0.95), bright))).toVar();
    const shine = pow(max(dot(n, normalize(L.add(vec3(0, 0, 1)))), 0), 26).toVar();
    body.addAssign(mix(vec3(1), front.mul(1.6), 0.55).mul(shine).mul(k.gloss).mul(0.34));
    return body;
  },
};
