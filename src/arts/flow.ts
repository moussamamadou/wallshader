import { Fn, clamp, cos, exp, float, fract, length, max, mix, sin, sqrt, vec2, vec3, TAU, type N } from '../engine/tsl';
import { ceiling, fbm, hash11, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const field = fbm(2);

/**
 * ShaderPaper's Flow Field: evenly spaced strands through a noise field, wheeling round one point and combing out to the
 * edges. Here the strands are the contour lines of one stream function, so they never cross or end, and each is a round
 * cord lit across its width. Lit strands on a dark ground, for white lettering.
 */
export const flow: ArtDef = {
  id: 'flow',
  name: 'Flow',
  line: 'Strands combed round a slow whirl',
  loop: 12,
  params: [
    { id: 'count', label: 'Strands', min: 8, max: 40, value: 18, ends: ['Few', 'Many'] },
    { id: 'turb', label: 'Turbulence', min: 0, max: 1.6, value: 0.75, ends: ['Calm', 'Wild'] },
    { id: 'whirl', label: 'Whirl', min: 0, max: 1, value: 0.8, ends: ['Open', 'Whirled'] },
    { id: 'weight', label: 'Weight', min: 0.2, max: 0.85, value: 0.55, ends: ['Fine', 'Heavy'] },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.35 },
    { id: 'light', label: 'Light', min: 0.12, max: 1, value: 0.3, ends: ['Dim', 'Bright'] },
  ],
  grab: ['angle', 'turb'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Copper', seed: 6, palette: ['#080302', '#2c0c05', '#7a2a0a', '#c8501a', '#ff8a3a'], grain: 0.08 },
    {
      name: 'Abyss',
      seed: 15,
      palette: ['#01060c', '#041e36', '#0a4c86', '#1a78d8', '#4aa8ff'],
      params: { count: 24, turb: 1.05 },
      grain: 0.08,
    },
    {
      name: 'Neon',
      seed: 28,
      palette: ['#050210', '#1c0848', '#5a10b8', '#e0208a', '#ff5a5a'],
      params: { whirl: 0.35, count: 14, weight: 0.62 },
      grain: 0.08,
    },
    {
      name: 'Moss',
      seed: 36,
      palette: ['#020803', '#0a2410', '#1c5a22', '#3c9a2a', '#8ac83a'],
      params: { count: 22, weight: 0.45, whirl: 1 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const h = (n: number) => hash11(seed.x.mul(7.1).add(n * 2.71));
    const dir = vec2(cos(k.angle), sin(k.angle)).toVar();
    // The whirl sits below the middle of a phone, out of the clock's way.
    const eye = vec2(h(1).sub(0.5).mul(0.6), h(2).mul(0.5).sub(0.75)).toVar();
    const stream = Fn(([s]: N[]) => {
      // The whirl turns the plane round the eye, more the nearer it is and not at all far away, so straight strands wind into a spiral.
      const r = length(s.sub(eye)),
        q = eye.add(
          rot2(
            s.sub(eye),
            k.whirl
              .mul(4)
              .mul(exp(r.mul(r).mul(-0.4)))
              .div(r.mul(1.5).add(0.35)),
          ),
        );
      return q.dot(vec2(dir.y.negate(), dir.x)).add(field(vec3(q.mul(0.5).add(orbit.mul(0.22)), seed.z)).mul(k.turb));
    });
    const v = stream(p).mul(k.count).toVar();
    const grad = length(
      vec2(
        stream(p.add(vec2(px, 0)))
          .mul(k.count)
          .sub(v),
        stream(p.add(vec2(0, px)))
          .mul(k.count)
          .sub(v),
      ),
    )
      .max(1e-5)
      .toVar();
    // Two strands go by in a loop.
    const f = fract(v.sub(go.mul(2 / TAU))).toVar();
    // Each strand keeps its drawn width where the field spreads them out, and thins where it crowds them, so they never merge.
    const half = k.weight
        .mul(0.5)
        .div(max(grad, k.count.mul(px)))
        .toVar(),
      off = f.sub(0.5).abs().div(grad).toVar();
    const cover = clamp(half.sub(off).div(1.5).add(0.5), 0, 1).toVar();
    const x = clamp(off.div(half), 0, 1).toVar();
    // A round cord: brightest along its crown, falling into shadow at both sides.
    const crown = sqrt(clamp(float(1).sub(x.mul(x)), 0, 1)).toVar();
    const tone = clamp(
      float(0.55)
        .sub(p.y.mul(0.14))
        .add(sin(p.x.mul(1.3).add(p.y.mul(0.7)).add(h(3).mul(TAU))).mul(0.2)),
      0,
      1,
    ).toVar();
    const strand = ramp(tone.mul(0.6).add(0.4).mul(crown.mul(0.3).add(0.7)))
      .mul(crown.mul(0.75).add(0.25))
      .toVar();
    const ground = mix(c[0], c[1], 0.15).toVar();
    const col = mix(ground, strand, cover).toVar();
    // Where strands crowd closer than a few pixels they settle into their average, so nothing shimmers.
    col.assign(
      mix(col, mix(ground, ramp(tone.mul(0.6).add(0.4)).mul(0.62), k.weight), clamp(grad.sub(0.3).div(0.25), 0, 1)),
    );
    return ceiling(col, k.light);
  },
};
