import {
  atan,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  length,
  log,
  mix,
  normalize,
  pow,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
} from '../engine/tsl';
import { noise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** ShaderPaper's Vortex: logarithmic spiral ribbons. Moving one ribbon along is the same as zooming, so it falls forever. */
export const vortex: ArtDef = {
  id: 'vortex',
  name: 'Vortex',
  line: 'Folded ribbons, falling inward',
  loop: 10,
  params: [
    { id: 'arms', label: 'Arms', min: 1, max: 9, value: 3, step: 1 },
    { id: 'pull', label: 'Pull', min: 0.4, max: 4, value: 1.7, ends: ['Pinwheel', 'Tunnel'] },
    { id: 'gap', label: 'Gaps', min: 0, max: 1, value: 0.22, ends: ['Closed', 'Open'] },
    { id: 'deep', label: 'Depth', min: 0.2, max: 2, value: 0.95 },
    { id: 'eye', label: 'Eye', min: 0, max: 1.6, value: 0.7, ends: ['Dark', 'Blazing'] },
    { id: 'pleat', label: 'Pleats', min: 0, max: 1, value: 0.4 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'pull'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Ultraviolet', seed: 48, palette: ['#07021c', '#3a14b8', '#a63bf2', '#ff8ae6', '#ffeefb'] },
    {
      name: 'Sun drain',
      seed: 46,
      palette: ['#1f0306', '#a3140f', '#ff5a1c', '#ffb53a', '#fff3c4'],
      params: { arms: 7, pull: 1.1 },
    },
    {
      name: 'Tide pool',
      seed: 69,
      palette: ['#021526', '#045a8c', '#0bb3b8', '#7ef0b4', '#f7ffe0'],
      params: { arms: 2, pull: 2.3 },
    },
    {
      name: 'Red alert',
      seed: 55,
      palette: ['#0d0208', '#7a0022', '#ff0f3c', '#ff4a4a', '#ffd0b8'],
      params: { arms: 5, pull: 1.3 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion)
      .div(Math.PI * 2)
      .toVar();
    const r = length(p).add(1e-4).toVar(),
      a = atan(p.y, p.x).toVar();
    const v = a
      .mul(k.arms)
      .div(Math.PI * 2)
      .add(log(r).mul(k.pull))
      .add(go)
      .add(seed.x)
      .toVar();
    const f = fract(v).toVar();
    // Across-ribbon direction in the plane, from the gradient of the spiral.
    const er = p.div(r).toVar(),
      et = vec2(er.y.negate(), er.x).toVar();
    const g = er
      .mul(k.pull)
      .add(et.mul(k.arms.div(Math.PI * 2)))
      .toVar();
    const rate = length(g).div(r).toVar();
    const dir = normalize(g).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.7)).toVar();
    const x = f.mul(2).sub(1).toVar();
    const folds = noise(vec3(x.mul(5), a.mul(1).cos().mul(1.5), a.sin().mul(1.5).add(seed.y)))
      .mul(k.pleat)
      .toVar();
    const n = normalize(vec3(dir.mul(x.mul(0.95).add(folds.mul(0.7))), float(0.72))).toVar();
    const lit = dot(n, L).mul(0.5).add(0.5).toVar();
    const deep = smoothstep(0, float(1.15).mul(k.deep), r).toVar();
    const crown = sqrt(clamp(x.mul(x).oneMinus(), 0, 1)).toVar();
    const col = ramp(lit.mul(0.62).add(crown.mul(0.2)).add(0.06).add(folds.mul(0.12)))
      .mul(lit.mul(0.6).add(0.5))
      .toVar();
    col.addAssign(c[4].mul(pow(clamp(dot(n, normalize(L.add(vec3(0, 0, 1)))), 0, 1), 28)).mul(0.42));
    const aa = rate.mul(px).mul(1.2).toVar();
    const w = k.gap.mul(0.2).toVar();
    const near = f.min(f.oneMinus()).toVar();
    const inside = smoothstep(w.sub(aa), w.add(aa).add(0.05), near);
    // The next ribbon tucks under this one.
    col.mulAssign(smoothstep(0, 0.34, f.oneMinus()).mul(0.45).add(0.55));
    col.assign(mix(c[0].mul(0.6), col, inside.mul(deep.mul(0.82).add(0.18))));
    // Ribbons finer than a pixel melt into their own average.
    col.assign(mix(col, mix(c[0], c[1], 0.6), smoothstep(0.25, 0.9, aa)));
    // The eye glows in the ribbons' own deep colour and only on the ribbons. Laid over everything in a pale one, it turned the gaps grey and the
    // middle milky.
    const eye = exp(r.mul(-4)).mul(k.eye).toVar();
    col.addAssign(mix(c[2], c[3], 0.35).mul(eye).mul(inside).mul(lit));
    // The far walls fall into shade, which keeps the centre and the clock both clear.
    col.mulAssign(smoothstep(0.95, 2.3, r).mul(k.deep.mul(0.34).add(0.3)).oneMinus());
    return col;
  },
};
