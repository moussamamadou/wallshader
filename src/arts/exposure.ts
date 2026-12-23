import { clamp, dot, exp, float, max, mix, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Two exposures on one frame. Each light is burnt out at its heart, breaks into colour around it, and falls to black. */
export const exposure: ArtDef = {
  id: 'exposure', name: 'Exposure', line: 'Light that got onto the film', loop: 20,
  params: [
    { id: 'burn', label: 'Exposure', min: 0.3, max: 2, value: 1, ends: ['Under', 'Over'] },
    { id: 'spread', label: 'Size', min: 0.5, max: 1.8, value: 1, ends: ['Tight', 'Wide'] },
    { id: 'split', label: 'Colour split', min: 0, max: 1.5, value: 0.8 },
    { id: 'edge', label: 'Shutter edge', min: 0, max: 1, value: 0.75, ends: ['None', 'Sharp'] },
    { id: 'warp', label: 'Distortion', min: 0, max: 1.4, value: 0.6 },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.4 },
  ],
  grab: ['angle', 'burn'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Tungsten', seed: 18, palette: ['#07040a', '#5a1030', '#f0402a', '#ffab3d', '#fff6e0'], grain: 0.55 },
    { name: 'Daybulb', seed: 5, palette: ['#03050c', '#1b2fb4', '#3f8cff', '#a8dcff', '#ffffff'], params: { burn: 1.2 }, grain: 0.55 },
    { name: 'Cross process', seed: 27, palette: ['#04080a', '#0b5a6a', '#e0338c', '#ffc24a', '#fffbe2'], params: { split: 1.2 }, grain: 0.55 },
    { name: 'Infrared', seed: 32, palette: ['#0a0312', '#5b12a8', '#ff2f6e', '#ffb0a0', '#fff4ee'], params: { spread: 1.25 }, grain: 0.55 },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp }) => {
    const q = rot2(p, k.angle.negate()).toVar();
    const bend = vec2(noise(vec3(q.mul(0.8).add(seed.xy), orbit.x.mul(0.3))), noise(vec3(q.mul(0.8).add(seed.yz), orbit.y.mul(0.3).add(5)))).mul(k.warp).mul(0.55).toVar();
    // Lights stand on a wide grid that never repeats exactly, so some of the frame always stays dark.
    const lamp = (v: N, o: N) => {
      const u = v.add(bend).add(o).toVar();
      const a = sin(u.x.mul(1.45).add(seed.x)).mul(sin(u.y.mul(1.3).add(seed.y).add(sin(u.x.mul(0.8)).mul(0.7))));
      const b = sin(dot(u, vec2(0.7, 1.2)).add(seed.z)).mul(0.4);
      return a.add(b).add(sin(th.add(seed.x)).mul(motion).mul(0.07));
    };
    /** How far one light has burnt the film at a point: 0 is untouched, 1 has nothing left to give. */
    const heat = (v: N, o: N, gain: N) => {
      const h = clamp(lamp(v, o).add(k.spread.sub(1).mul(0.6)).add(0.5).div(1.72), 0, 1.2).toVar();
      return clamp(h.mul(h).mul(0.62).add(h.mul(h).mul(h).mul(h).mul(0.62)).mul(gain), 0, 1);
    };
    const cut = dot(q, vec2(0.94, 0.34)).add(sin(th).mul(motion).mul(0.05)).sub(0.12).toVar();
    // The second exposure stops hard at the shutter on one side, and thins out across the frame on the other.
    const gate = mix(float(0.6), smoothstep(px.negate(), px, cut).mul(exp(max(cut, 0).mul(-0.55))), k.edge).toVar();
    const v2 = rot2(q, float(1.1)).mul(0.86).add(vec2(1.7, 0.6)).toVar();
    const both = (o: N) => {
      const a = heat(q, o, k.burn), b = heat(v2, o.mul(1.6), k.burn.mul(0.85)).mul(gate);
      return float(1).sub(float(1).sub(a).mul(float(1).sub(b)));
    };
    // Red, green and blue answer from slightly different places, so every slope of light breaks into colour.
    const away = vec2(0.085, -0.05).mul(k.split).toVar();
    const glow = (t: N) => ramp(t).mul(smoothstep(-0.05, 0.4, t).mul(0.75).add(0.25));
    return vec3(glow(both(away)).x, glow(both(vec2(0))).y, glow(both(away.negate())).z);
  },
};
