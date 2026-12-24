import {
  Break,
  Fn,
  If,
  Loop,
  atan,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  length,
  max,
  min,
  mix,
  pow,
  sin,
  smoothstep,
  step,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash22, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * Fine hairs, each one drawn, combed along a slow curve. Five coats lie over each other, the top one thinnest, and every hair has a root, a
 * tip and its own bend. A band of light rolls over them.
 */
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
  build: ({ p, px, ext, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    // Across the hairs and along them. They sweep round a point far outside the frame, and waver on the way.
    const hub = vec2(ext.x.mul(1.15).add(0.9), ext.y.mul(-0.5).sub(0.7)).toVar();
    const comb = Fn(([q]: N[]) => {
      const d = q.sub(hub).toVar();
      const r = length(d).toVar(),
        run = atan(d.y, d.x.negate()).mul(2.6).toVar();
      const wave = sin(run.mul(1.35).add(seed.x).add(sin(th).mul(motion).mul(0.28)))
        .mul(0.36)
        .add(sin(run.mul(2.5).add(r.mul(1.4)).add(seed.y).add(cos(th).mul(motion).mul(0.35))).mul(0.15))
        .mul(k.comb);
      return vec2(r.add(wave), run.add(r.mul(0.18)));
    });
    const at = comb(p).toVar();
    const e = 0.004;
    const slope = vec2(comb(p.add(vec2(e, 0))).x.sub(at.x), comb(p.add(vec2(0, e))).x.sub(at.x))
      .div(e)
      .toVar();
    const steep = length(slope).toVar();
    // Measured from the hub, the heading never comes near a half turn, where an angle would jump.
    const out = p.sub(hub).toVar();
    const count = k.fine.mul(44).toVar(),
      aa = px.mul(count).mul(steep).max(0.001).toVar();
    const lean = atan(out.x.mul(slope.y).sub(out.y.mul(slope.x)), dot(out, slope));
    const lie = lean.mul(1.5).add(at.x.mul(1.9)).add(at.y.mul(0.5)).mul(k.bands).sub(go).toVar();
    const col = vec3(0).toVar(),
      left = float(1).toVar();
    Loop(5, ({ i }: { i: N }) => {
      If(left.lessThan(0.01), () => {
        Break();
      });
      const coat = float(i).toVar();
      const u = at.x
        .add(sin(at.y.mul(2.1).add(coat.mul(2.4))).mul(0.03))
        .mul(count)
        .add(coat.mul(17.37).add(200))
        .toVar();
      const near = floor(u).toVar();
      Loop({ start: -2, end: 2, type: 'int', condition: '<=', name: 'j' }, ({ j }: { j: N }) => {
        const id = near.add(float(j)).toVar();
        const h = hash22(vec2(id, coat.add(seed.z))).toVar();
        const t = at.y.div(k.length.mul(0.62)).add(h.x.mul(7)).add(50).toVar();
        const piece = floor(t).toVar(),
          f = t.sub(piece).toVar();
        const g = hash22(vec2(id.add(piece.mul(31)), coat.add(9))).toVar();
        // A tuft draws the tips of its hairs together, and the rest is each hair's own bend.
        const tuft = floor(id.div(5)).add(0.5).mul(5).sub(id.add(0.5));
        const bend = clamp(
          f
            .mul(f)
            .mul(tuft.mul(0.36).mul(k.clump).add(g.x.sub(0.5).mul(1.1)))
            .add(
              sin(th.add(at.y.mul(2)).add(g.y.mul(3)))
                .mul(motion)
                .mul(f)
                .mul(0.22),
            ),
          -1.35,
          1.35,
        );
        const x = u.sub(id).sub(0.5).sub(h.y.sub(0.5).mul(0.7)).sub(bend).toVar();
        const thick = smoothstep(0, 0.1, f).mul(pow(f.oneMinus(), 0.55)).mul(g.y.mul(0.22).add(0.34)).toVar();
        // The top coats have gaps, so the ones below are seen.
        const there = step(float(0.62).sub(coat.mul(0.2)), g.x.add(h.y).mul(0.5));
        // The exact share of the pixel this hair covers, so hairs finer than a pixel stay even and do not break into dots.
        const cover = min(x.add(aa.mul(0.5)), thick)
          .sub(max(x.sub(aa.mul(0.5)), thick.negate()))
          .div(aa)
          .clamp(0, 1)
          .mul(there)
          .mul(left)
          .toVar();
        If(cover.greaterThan(0.003), () => {
          const side = x.div(thick.max(0.02)).clamp(-1, 1).toVar();
          const wave = sin(lie.add(g.x.sub(0.5).mul(1.1)))
            .mul(0.5)
            .add(0.5)
            .toVar();
          const broad = wave.mul(wave).toVar(),
            crest = pow(
              sin(lie.add(1.1).add(g.y.sub(0.5).mul(0.9)))
                .mul(0.5)
                .add(0.5),
              12,
            ).toVar();
          const blur = smoothstep(0.6, 2.4, aa.div(thick.max(0.02))).toVar();
          const round = mix(float(1).sub(side.mul(side).mul(0.62)), float(0.8), blur).toVar();
          const hair = ramp(broad.mul(0.74).add(0.09).add(g.y.sub(0.5).mul(0.14)))
            .mul(broad.mul(1.05).add(0.13))
            .mul(round)
            .mul(f.mul(0.75).add(0.5))
            .toVar();
          const line = mix(exp(side.add(0.3).mul(side.add(0.3)).mul(-9)), float(0.42), blur);
          hair.addAssign(
            c[4]
              .mul(line)
              .mul(crest.mul(0.85).add(broad.mul(0.1)))
              .mul(f.mul(0.8).add(0.2))
              .mul(k.sheen),
          );
          // Each coat lies in the shade of the ones over it.
          col.addAssign(hair.mul(cover).mul(exp(coat.mul(-0.3))));
          left.subAssign(cover);
        });
      });
    });
    const base = sin(lie).mul(0.5).add(0.5).toVar();
    return col.add(
      ramp(base.mul(base).mul(0.6).add(0.04))
        .mul(base.mul(0.22).add(0.03))
        .mul(clamp(left, 0, 1)),
    );
  },
};
