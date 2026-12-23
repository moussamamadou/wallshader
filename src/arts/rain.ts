import { Fn, abs, clamp, dot, exp, float, floor, fract, length, max, mix, mod, sin, smoothstep, vec2, vec3, vec4, type N, TAU } from '../engine/tsl';
import { hash21, hash23, noise, sq, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * City lights through a wet window. The drops are lenses: each one bends its view of the lights behind it,
 * upside down and in focus, while the misted glass around it keeps them soft. Runs wipe the mist as they fall.
 */
export const rain: ArtDef = {
  id: 'rain', name: 'Rain', line: 'City lights through a wet window', loop: 20,
  params: [
    { id: 'drops', label: 'Drops', min: 0, max: 1, value: 0.62, ends: ['Few', 'Many'] },
    { id: 'runs', label: 'Runs', min: 0, max: 1, value: 0.6, ends: ['Few', 'Many'] },
    { id: 'size', label: 'Drop size', min: 0.6, max: 1.8, value: 1, ends: ['Fine', 'Heavy'] },
    { id: 'mist', label: 'Mist', min: 0, max: 1, value: 0.5, ends: ['Clear', 'Misted'] },
    { id: 'lights', label: 'Lights', min: 0.1, max: 1, value: 0.6, ends: ['Few', 'Many'] },
    { id: 'glow', label: 'Brightness', min: 0.3, max: 1.8, value: 1.15 },
    { id: 'street', label: 'Street level', min: -1, max: 1, value: -0.25, ends: ['Low', 'High'] },
  ],
  grab: ['street', 'glow'],
  poses: { phone: { x: 0, y: 0, zoom: 0.95 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Last tram', seed: 5, palette: ['#070a1c', '#1d2a5c', '#ff5a5f', '#ffb04a', '#fff1d0'] },
    { name: 'Neon alley', seed: 13, palette: ['#0a0418', '#3a1469', '#ff2e93', '#3fd8ff', '#f4f0ff'], params: { lights: 0.75 } },
    { name: 'Sodium', seed: 27, palette: ['#0d0703', '#4a220a', '#e8731a', '#ffbd59', '#fff3d6'], params: { runs: 0.8, street: -0.05 } },
    { name: 'Harbour', seed: 38, palette: ['#03141a', '#0b4450', '#19a08f', '#8fe6c0', '#fdf7dc'], params: { mist: 0.65, drops: 0.75 } },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const turns = travel(th, motion).div(TAU).toVar(); // whole turns by the end of the loop

    /** The street, as discs of light. `soft` is how far out of focus it is. */
    const street = Fn(([u, soft]: N[]) => {
      const up = u.y.sub(k.street).toVar();
      const col = mix(ramp(0.17), ramp(0.015), smoothstep(-0.7, 0.9, up)).toVar();
      col.addAssign(mix(c[1], c[2], 0.3).mul(exp(sq(up.add(0.1).div(0.4)).negate())).mul(0.26));
      ([[1.7, 0.75, 0.62], [2.9, 1.15, 0.8], [4.9, 1.3, 0.9]] as const).forEach(([n, bright, many], layer) => {
        const g = u.mul(n).add(seed.xy).add(layer * 13.7).toVar(), id = floor(g).toVar(), f = g.sub(id).toVar();
        for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) {
          const at = id.add(vec2(x, y)).toVar();
          const h = hash23(at.add(3.3)).toVar(), h2 = hash21(at.add(71.9)).toVar();
          const d = length(vec2(x, y).add(h.xy.mul(0.8).add(0.1)).sub(f)).toVar();
          const r = h.z.mul(0.24).add(0.2).mul(mix(float(0.42), float(1), soft)).toVar();
          // Lights crowd at street level and thin out toward the sky.
          const high = at.y.add(0.5).sub(seed.y).sub(layer * 13.7).div(n).sub(k.street);
          const on = smoothstep(0.02, -0.02, h2.sub(k.lights.mul(many).mul(exp(sq(high.add(0.15).div(0.62)).negate()).mul(1.15).add(0.03))));
          const blink = sin(th.mul(floor(h2.mul(29)).mod(3).add(1)).add(h.x.mul(TAU))).mul(0.16).mul(motion.min(1.5)).add(0.84);
          const disc = smoothstep(r.mul(soft.mul(0.16).add(1.06)), r.mul(soft.mul(-0.16).add(0.9)), d).mul(sq(d.div(r)).mul(0.35).add(0.65));
          const tint = ramp(fract(h.x.mul(7.7).add(h2.mul(3))).mul(0.46).add(0.42));
          col.addAssign(tint.mul(disc).mul(on).mul(blink).mul(bright * 0.62).mul(h.y.mul(0.8).add(0.45)));
        }
      });
      return col;
    });

    /** A drop as seen from its own middle: xy from -1 to 1, then how much of it covers this pixel, then how clean the glass is. */
    const aa = px.mul(1.1).toVar();

    /** Runs: one column per drop, falling a whole number of repeats per loop so the last frame meets the first. */
    const fall = (n: number, layer: number) => Fn(() => {
      const TALL = 4.6, REPEAT = 3;
      const wide = float(n).div(k.size).toVar();
      const u = p.mul(wide).add(vec2(layer * 5.37, 0)).toVar();
      const col = floor(u.x).toVar(), x = u.x.sub(col).toVar();
      const hc = hash23(vec2(col.add(seed.x.floor()), layer * 9 + 2)).toVar();
      const speed = hc.y.greaterThan(0.55).select(2, 1);
      const v = u.y.div(TALL).add(hc.x.mul(REPEAT)).add(turns.mul(REPEAT).mul(speed)).toVar();
      const row = floor(v).toVar();
      const h = hash23(vec2(col.mul(3.17).add(layer * 41), mod(row, REPEAT).add(seed.y.floor()))).toVar();
      // It holds, then slips: the middle of the drop drifts against the steady fall.
      const at = h.y.mul(0.16).add(0.24).add(sin(th.mul(3).add(h.x.mul(TAU))).mul(0.055).mul(motion.min(1)));
      const dy = fract(v).sub(at).mul(TALL).toVar();
      const path = (y: N) => h.x.sub(0.5).mul(0.2).add(0.5).add(sin(y.mul(1.15).add(hc.z.mul(TAU))).mul(0.1)).add(sin(y.mul(2.9).add(hc.x.mul(TAU))).mul(0.035));
      const here = smoothstep(0.01, 0, h.z.sub(k.runs)).toVar();
      const r = h.x.mul(0.06).add(0.12).toVar();
      const q = vec2(x.sub(path(u.y.sub(dy))), dy.greaterThan(0).select(dy.mul(0.6), dy)).div(r).toVar();
      const w = aa.mul(wide).div(r).toVar();
      const body = smoothstep(w.add(1), float(1).sub(w), length(q)).mul(here).toVar();
      const off = x.sub(path(u.y)).toVar(), up = clamp(dy.div(TALL * 0.66), 0, 1).toVar();
      const track = r.mul(float(0.95).sub(up.mul(0.55)));
      const clean = smoothstep(track.mul(1.15), track.mul(0.55), abs(off)).mul(smoothstep(0, 0.1, dy)).mul(smoothstep(1, 0.25, up)).mul(here).toVar();
      // Beads it leaves on the way, fixed to the glass.
      const by = u.y.div(0.34).toVar(), b = hash23(vec2(col.add(layer * 17), floor(by))).toVar();
      const br = b.z.mul(0.055).add(0.018).mul(smoothstep(1, 0.5, up)).mul(smoothstep(0.1, 0.5, dy)).add(1e-4).toVar();
      const bq = vec2(off.sub(b.x.sub(0.5).mul(0.07)), fract(by).sub(0.5).mul(0.34)).div(br).toVar(), bw = aa.mul(wide).div(br);
      const bead = smoothstep(bw.add(1), float(1).sub(bw), length(bq)).mul(here).mul(smoothstep(0.02, 0.03, br));
      return body.greaterThan(bead).select(vec4(q, body, clean), vec4(bq, bead, clean));
    })();

    /** Drops that stay put, swell and dry. */
    const rest = (n: number, layer: number, big: number) => Fn(() => {
      const wide = float(n).div(k.size).toVar();
      const g = p.mul(wide).add(seed.yz).add(layer * 7.7).toVar(), id = floor(g).toVar();
      const h = hash23(id.add(layer * 23)).toVar(), h2 = hash21(id.add(57.3)).toVar();
      const here = smoothstep(0.01, 0, h2.sub(k.drops.mul(0.85)));
      const swell = sin(th.add(h.z.mul(TAU))).mul(0.18).mul(motion.min(1.5)).add(0.85);
      const r = h.z.mul(h.z).mul(0.72).add(0.28).mul(big).mul(swell).toVar();
      const q0 = g.sub(id).sub(h.xy.mul(0.44).add(0.28)).toVar();
      const q = q0.mul(vec2(h.x.mul(0.3).add(1), 1)).div(r).toVar();
      // Never quite round.
      const lump = noise(vec3(q.mul(0.9), h2.mul(50))).mul(0.16);
      const w = aa.mul(wide).div(r);
      return vec4(q, smoothstep(w.add(1), float(1).sub(w), length(q).add(lump)).mul(here), 0);
    })();

    const small = rest(9, 1, 0.27).toVar(), mid = rest(4.1, 2, 0.3).toVar(), a = fall(3.1, 1).toVar(), b = fall(1.75, 2).toVar();
    const clean = max(a.w, b.w).toVar();
    const drop = small.toVar();
    for (const d of [mid, a, b]) drop.assign(d.z.greaterThan(0.004).and(d.z.greaterThanEqual(drop.z.mul(0.5))).select(d, drop));
    const q = drop.xy, on = drop.z.toVar(), r = length(q).toVar();

    const lens = vec2(p.x.mul(0.8).sub(q.x.mul(0.95)), k.street.sub(0.1).sub(q.y.mul(1.05)));
    const inside = on.greaterThan(0.5);
    const seen = street(inside.select(lens, p), inside.select(float(0.1), float(1))).toVar();
    // Mist scatters the light of the whole street back at the viewer.
    const veil = mix(ramp(0.3), ramp(0.12), smoothstep(-0.8, 1, p.y.sub(k.street))).mul(0.75);
    const breath = noise(vec3(p.mul(1.3).add(seed.xy), 3)).mul(0.22).add(0.8);
    const out = mix(seen, seen.mul(0.72).add(veil.mul(0.5)), k.mist.mul(breath).mul(float(1).sub(clean.mul(0.85)))).toVar();
    // Each drop leaves a faint dark edge on the glass, a bright bow at its foot and one glint.
    const lensed = seen.mul(1.25).add(ramp(0.4).mul(0.05)).toVar();
    lensed.mulAssign(float(1).sub(smoothstep(0.55, 1.02, r).mul(0.72)));
    lensed.addAssign(mix(c[3], c[4], 0.4).mul(smoothstep(0.5, 0.86, r)).mul(smoothstep(1, 0.86, r)).mul(smoothstep(0.1, 0.9, q.y.negate().div(max(r, 0.05)))).mul(0.42));
    lensed.addAssign(c[4].mul(smoothstep(0.24, 0.1, length(q.sub(vec2(-0.32, 0.42))))).mul(0.5));
    return mix(out, lensed, on).mul(k.glow).mul(float(1).add(dot(p, vec2(0, -0.03))));
  },
};
