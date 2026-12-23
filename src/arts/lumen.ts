import { Loop, atan, clamp, cos, exp, float, max, mix, normalize, select, sin, smoothstep, vec3, type N } from '../engine/tsl';
import { noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Folded sheets of light, hung one behind another in the dark. The picture adds up everything a line of sight passes through. */
export const lumen: ArtDef = {
  id: 'lumen', name: 'Lumen', line: 'Light, folded in the dark', loop: 20,
  params: [
    { id: 'fold', label: 'Folds', min: 0.2, max: 1.6, value: 0.9, ends: ['Smooth', 'Folded'] },
    { id: 'thin', label: 'Thickness', min: 0.4, max: 2.2, value: 1, ends: ['Fine', 'Thick'] },
    { id: 'dark', label: 'Darkness', min: 0, max: 1.4, value: 0.5, ends: ['Full', 'Mostly dark'] },
    { id: 'depth', label: 'Depth', min: 0.3, max: 1.8, value: 1, ends: ['Shallow', 'Deep'] },
    { id: 'glow', label: 'Brightness', min: 0.4, max: 1.8, value: 1 },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.5 },
  ],
  grab: ['angle', 'fold'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Rose gold', seed: 30, palette: ['#07060c', '#4a2350', '#c9566e', '#f4b48a', '#fff1dc'], grain: 0.3 },
    { name: 'Deep field', seed: 14, palette: ['#03060d', '#123a7a', '#3a86c8', '#9fdbe6', '#fbfff8'], params: { fold: 1.1 }, grain: 0.3 },
    { name: 'Halogen', seed: 27, palette: ['#080503', '#6b2a08', '#e07a1a', '#ffd070', '#fffbe8'], params: { thin: 0.75 }, grain: 0.3 },
    { name: 'Ultramarine', seed: 37, palette: ['#05040e', '#2f1aa0', '#8a4be8', '#f09ad8', '#fff0f0'], params: { angle: -0.6 }, grain: 0.3 },
  ],
  build: ({ p, th, motion, seed, k, ramp, c }) => {
    const q = rot2(p, k.angle.negate()).toVar();
    const ray = normalize(vec3(q.mul(0.42), 1)).toVar();
    const sum = vec3(0).toVar(), last = float(9).toVar();
    const steps = 22, span = 2.2;
    Loop(steps, ({ i }: N) => {
      const z = float(i).add(0.5).div(steps).toVar();
      const s = vec3(q, 0).add(ray.mul(z.mul(span).mul(k.depth))).add(vec3(seed.x, seed.y, seed.z)).toVar();
      // Three bends, each turning the axes, fold flat sheets into cloth.
      for (const [f, a, o, d] of [[0.95, 0.52, 0.7, 1], [1.75, 0.27, 2.9, -1], [2.9, 0.07, 4.6, 1]] as const) {
        const w = sin(th.mul(d).add(o)).mul(motion).mul(0.36);
        s.addAssign(sin(s.yzx.mul(f).add(o).add(w)).mul(a).mul(k.fold));
      }
      const sheet = sin(s.y.mul(2.05)).div(2.05).toVar();
      const width = k.thin.mul(0.05).mul(z.mul(1.3).add(0.6)).toVar();
      // The light between this step and the last one, summed exactly. Taken point by point, thin sheets would break up into stripes.
      const gap = sheet.sub(last).toVar(), wide = gap.abs().max(1e-3).toVar();
      const whole = atan(sheet.div(width)).sub(atan(last.div(width))).abs().mul(width).div(wide);
      const lightHere = select(i.equal(0).or(gap.abs().lessThan(1e-3)), float(1).div(sheet.mul(sheet).div(width.mul(width)).add(1)), whole).toVar();
      last.assign(sheet);
      const mask = smoothstep(k.dark.mul(0.9).sub(0.75), k.dark.mul(0.9).add(0.45), sin(s.x.mul(0.85)).mul(0.6).add(sin(s.z.mul(1.3).add(s.x.mul(0.4))).mul(0.5)));
      const tone = sin(s.x.mul(0.7).add(s.z.mul(0.9))).mul(0.27).add(0.6).sub(z.mul(0.2));
      sum.addAssign(ramp(clamp(tone, 0.12, 0.95)).mul(mask).mul(lightHere).mul(exp(z.mul(-1.1))));
    });
    const haze = noise(vec3(q.mul(0.5), seed.x)).mul(0.25).add(0.6);
    const lit = sum.mul(k.glow).mul(7.5 / steps).toVar();
    const col = c[0].mul(haze).add(lit).toVar();
    // The brightest folds go toward the lightest colour instead of clipping.
    const peak = max(max(lit.x, lit.y), lit.z);
    col.assign(mix(col, c[4], smoothstep(1.1, 3.4, peak).mul(0.7)));
    // Rolled off by its brightest channel, so strong light keeps its colour.
    const top = max(max(col.x, col.y), col.z).max(1e-4).toVar();
    return col.mul(float(1).sub(exp(top.mul(-1.5))).div(top)).mul(cos(p.y.mul(0.2)).mul(0.03).add(1));
  },
};
