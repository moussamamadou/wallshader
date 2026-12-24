import { Fn, Loop, clamp, cos, float, mix, pow, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { noise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Fine strands combed along a slow current. Each strand is a grain of noise smeared along it, and a band of light rolls over them. */
export const groom: ArtDef = {
  id: 'groom',
  name: 'Groom',
  line: 'Combed strands with a sheen rolling over them',
  loop: 8,
  params: [
    { id: 'comb', label: 'Combing', min: 0.4, max: 1.7, value: 1, ends: ['Straight', 'Swirled'] },
    { id: 'length', label: 'Strands', min: 0.5, max: 1.7, value: 1, ends: ['Short', 'Long'] },
    { id: 'clump', label: 'Clumps', min: 0, max: 1.6, value: 0.8, ends: ['Even', 'Tufted'] },
    { id: 'sheen', label: 'Sheen', min: 0, max: 1.6, value: 0.9, ends: ['Matte', 'Silky'] },
    { id: 'bands', label: 'Light bands', min: 0.7, max: 2, value: 1, ends: ['Wide', 'Close'] },
    { id: 'fine', label: 'Fineness', min: 0.6, max: 1.5, value: 1, ends: ['Thick', 'Fine'] },
  ],
  grab: ['comb', 'bands'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9, turn: 0.5 } },
  presets: [
    { name: 'Ember', seed: 4, palette: ['#0e0224', '#4c12c8', '#ff2a6c', '#ff9430', '#fff2d0'], grain: 0.08 },
    { name: 'Parrot', seed: 19, palette: ['#010f14', '#005a70', '#00b89a', '#8cf05a', '#fcffe0'], grain: 0.08 },
    {
      name: 'Electric',
      seed: 27,
      palette: ['#02031a', '#0b2ae0', '#009dff', '#59f2ff', '#ffffff'],
      params: { comb: 1.25 },
      grain: 0.08,
    },
    {
      name: 'Orchid',
      seed: 40,
      palette: ['#140018', '#7a0a9c', '#ff2fb4', '#ff8fb0', '#fff0e6'],
      params: { bands: 1.3, clump: 1.2 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const swayA = sin(th).mul(motion).mul(0.3).toVar(),
      swayB = cos(th).mul(motion).mul(0.3).toVar();
    const angle = Fn(([q]: N[]) =>
      sin(
        q.x
          .mul(1.15)
          .add(sin(q.y.mul(0.9).add(seed.x)).mul(0.8))
          .add(swayA),
      )
        .mul(1.25)
        .add(sin(q.y.mul(1.25).sub(q.x.mul(0.45)).add(seed.y).add(swayB)).mul(0.95))
        .mul(k.comb)
        .add(1.2),
    );
    const steps = 20;
    const q = vec2(p).toVar(),
      sum = float(0).toVar(),
      weight = float(0).toVar(),
      tuft = float(0).toVar();
    const f = k.fine.mul(50).toVar();
    Loop(steps, ({ i }: { i: N }) => {
      const w = float(1).sub(float(i).div(steps)).toVar();
      sum.addAssign(noise(vec3(q.mul(f), seed.z)).mul(w));
      weight.addAssign(w);
      const a = angle(q).toVar();
      q.subAssign(vec2(cos(a), sin(a)).mul(k.length.mul(0.0106)));
    });
    // The root of a strand decides which tuft it belongs to.
    tuft.assign(noise(vec3(q.mul(6.5), seed.z.add(5))).add(noise(vec3(q.mul(14), seed.z.add(9))).mul(0.5)));
    // Strands thinner than a pixel would only sparkle, so they melt into an even sheen.
    const seen = smoothstep(0.03, 0.01, px.mul(k.fine));
    const strand = sum.div(weight).mul(4).mul(seen).add(tuft.mul(0.42).mul(k.clump)).toVar();
    const lie = angle(p)
      .mul(1.25)
      .add(p.y.mul(0.9))
      .add(p.x.mul(0.4))
      .mul(k.bands)
      .add(strand.mul(0.42))
      .sub(travel(th, motion))
      .toVar();
    const wave = sin(lie).mul(0.5).add(0.5).toVar(),
      broad = wave.mul(wave).toVar(),
      crest = pow(sin(lie.add(1.1)).mul(0.5).add(0.5), 14);
    const body = clamp(strand.add(0.5), 0, 1.4).toVar();
    const col = ramp(broad.mul(0.74).add(0.09).add(strand.mul(0.09)))
      .mul(broad.add(0.12))
      .mul(mix(float(0.55), float(1.3), body.div(1.4)))
      .toVar();
    return col.add(
      c[4]
        .mul(crest)
        .mul(clamp(strand.add(0.32), 0, 1))
        .mul(k.sheen)
        .mul(0.62),
    );
  },
};
