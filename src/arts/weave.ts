import { abs, clamp, cos, float, floor, max, mix, mod, pow, select, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { hash11, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Broad satin bands, over one and under one. A slow change of light passes along them. */
export const weave: ArtDef = {
  id: 'weave', name: 'Weave', line: 'Over one, under one', loop: 14,
  params: [
    { id: 'count', label: 'Bands', min: 1, max: 6, value: 1.7, ends: ['Broad', 'Narrow'] },
    { id: 'gap', label: 'Gap', min: 0, max: 0.5, value: 0.04, ends: ['Tight', 'Open'] },
    { id: 'round', label: 'Roundness', min: 0, max: 1.4, value: 0.8, ends: ['Flat', 'Padded'] },
    { id: 'sheen', label: 'Sheen', min: 0, max: 1.4, value: 0.7 },
    { id: 'mix', label: 'Colour mix', min: 0, max: 1, value: 0.45, ends: ['Even', 'Mixed'] },
    { id: 'angle', label: 'Angle', min: -1.57, max: 1.57, value: 0.785 },
  ],
  grab: ['angle', 'gap'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Marine', seed: 8, palette: ['#050b2c', '#1233a0', '#2f7cf0', '#8cc6ff', '#fdf3dc'] },
    { name: 'Berry', seed: 17, palette: ['#210420', '#7a1160', '#e0367c', '#ff9a8a', '#ffe9d8'], params: { mix: 0.7 } },
    { name: 'Saffron', seed: 25, palette: ['#3b1204', '#b34a08', '#f59a1c', '#ffd36b', '#fff6d8'], params: { count: 1.6, round: 1.1 } },
    { name: 'Linen', seed: 40, palette: ['#8b8f86', '#b9bbb0', '#dcdacd', '#efece1', '#fffdf6'], params: { count: 3, mix: 0.25 } },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp, c }) => {
    const g = rot2(p, k.angle).mul(k.count).toVar();
    const id = floor(g).toVar(), f = g.sub(id).sub(0.5).toVar();
    const over = mod(id.x.add(id.y), 2).greaterThan(0.5).toVar();
    const half = float(0.5).sub(k.gap.mul(0.5)).toVar();
    const aa = px.mul(k.count).toVar();
    const go = travel(th, motion).toVar();
    // One band at this point: across is -1 to 1 over its width, along is where it stands between two crossings.
    const band = (across: N, along: N, row: N, way: number, place: N, top: boolean) => {
      const x = across.div(half).toVar();
      const own = hash11(row.mul(3.7).add(way * 19).add(seed.x)).toVar();
      const drift = noise(vec3(p.mul(0.6).add(seed.xy), way)).toVar();
      const pass = sin(place.mul(0.9).add(own.mul(6.283)).sub(go)).toVar();
      const rise = cos(along.mul(Math.PI)).toVar(); // highest in the middle of the crossing
      const tone = own.sub(0.5).mul(0.7).mul(k.mix).add(drift.mul(0.22)).add(pass.mul(0.1)).add(way * 0.16 + 0.42).toVar();
      const pad = float(1).sub(pow(abs(x), 2.6).mul(0.55).mul(k.round)).toVar();
      const bend = top ? mix(float(1), rise.mul(0.5).add(0.56), k.round.min(1)) : float(1).sub(rise.mul(0.6)).max(0.2);
      const body = ramp(clamp(tone.add(rise.mul(top ? 0.1 : -0.12)), 0.03, 0.98)).mul(pad).mul(bend).toVar();
      // Satin: a bright bar across the crown of each crossing, broken by fine threads.
      const thread = noise(vec3(x.mul(18), place.mul(1.1), row.add(way * 7))).mul(0.06);
      const crown = pow(clamp(cos(along.add(pass.mul(0.13)).mul(Math.PI * 1.05)), 0, 1), 9).add(thread.mul(rise));
      if (top) body.addAssign(mix(c[3], c[4], 0.5).mul(max(crown, 0)).mul(pad).mul(k.sheen).mul(0.42));
      return { body, on: smoothstep(aa, aa.negate(), abs(across).sub(half)) };
    };
    // Upright and level bands take turns on top.
    const a = select(over, f, vec2(f.y, f.x)).toVar();
    const rowTop = select(over, id.x, id.y), rowLow = select(over, id.y, id.x);
    const wayTop = select(over, float(0), float(1));
    const placeTop = select(over, g.y, g.x), placeLow = select(over, g.x, g.y);
    const pick = (across: N, along: N, row: N, w: N, place: N, top: boolean) => {
      const u = band(across, along, row, 0, place, top), v = band(across, along, row, 1, place, top);
      return { body: mix(u.body, v.body, w), on: u.on };
    };
    const low = pick(a.y, a.x, rowLow, float(1).sub(wayTop), placeLow, false), high = pick(a.x, a.y, rowTop, wayTop, placeTop, true);
    const col = ramp(0.02).mul(0.5).toVar();
    col.assign(mix(col, low.body, low.on));
    // The band on top shades the one below on both sides.
    col.mulAssign(float(1).sub(smoothstep(0.24, 0, abs(a.x).sub(half)).mul(0.62)));
    col.assign(mix(col, high.body, high.on));
    return col.mul(orbit.x.mul(0.01).add(1));
  },
};
