import { Fn, abs, clamp, cos, dot, exp, float, floor, max, min, mix, normalize, pow, sin, smoothstep, vec2, vec3, vec4, type N } from '../engine/tsl';
import { fbm, hash23, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** A cooling crust: plates of rock that shift on what is still molten underneath. The seams light the rock beside them. */
export const magma: ArtDef = {
  id: 'magma', name: 'Magma', line: 'Thin crust, bright seams', loop: 18,
  params: [
    { id: 'size', label: 'Plates', min: 0.7, max: 3.2, value: 1.5, ends: ['Large', 'Small'] },
    { id: 'open', label: 'Seams', min: 0.2, max: 1.8, value: 0.85, ends: ['Closed', 'Open'] },
    { id: 'heat', label: 'Heat', min: 0.2, max: 1.6, value: 1 },
    { id: 'spread', label: 'Hot spots', min: 0, max: 1, value: 0.65, ends: ['Even', 'Patchy'] },
    { id: 'rough', label: 'Rock', min: 0, max: 1.4, value: 0.8, ends: ['Smooth', 'Rough'] },
    { id: 'warp', label: 'Cracking', min: 0, max: 1.2, value: 0.6, ends: ['Clean', 'Broken'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.3 },
  ],
  grab: ['light', 'open'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.95 } },
  presets: [
    { name: 'Caldera', seed: 8, palette: ['#0c0708', '#5a0f0a', '#ff4a12', '#ffb02e', '#fff6cf'] },
    { name: 'Glacier', seed: 21, palette: ['#04101f', '#0d3f6e', '#1d9bd6', '#8fe9f5', '#ffffff'], params: { size: 1.2, rough: 0.5 } },
    { name: 'Kintsugi', seed: 33, palette: ['#14202b', '#3b5a68', '#d99a2b', '#ffd98a', '#fff9e6'], params: { rough: 0.15, warp: 0.35, size: 1.05, open: 0.55, spread: 0.2 } },
    { name: 'Ultraviolet', seed: 47, palette: ['#08040f', '#3a0f63', '#c22bd6', '#ff8ad0', '#fff0fa'], params: { size: 1.9 } },
  ],
  build: ({ p, px, orbit, seed, k, ramp, c }) => {
    /** Cells with straight seams. Returns the way away from the nearest seam, how far off it is, and a number for the plate. */
    const plates = Fn(([g, sway]: N[]) => {
      const id = floor(g).toVar(), f = g.sub(id).toVar();
      const spot = (o: N) => { const h = hash23(id.add(o)), a = h.z.mul(6.2832); return vec3(o.add(h.xy.mul(0.7).add(0.15)).add(vec2(sway.x.mul(cos(a)).sub(sway.y.mul(sin(a))), sway.x.mul(sin(a)).add(sway.y.mul(cos(a))))).sub(f), h.z); };
      const best = vec4(0, 0, 9, 0).toVar();
      for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) {
        const r = spot(vec2(x, y)).toVar(), d = dot(r.xy, r.xy);
        best.assign(d.lessThan(best.z).select(vec4(r.xy, d, r.z), best));
      }
      const out = vec3(0, 0, 9).toVar();
      for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) {
        if (Math.abs(x) + Math.abs(y) > 3) continue;
        const r = spot(vec2(x, y)).xy.toVar(), v = r.sub(best.xy).toVar(), n = normalize(v.add(1e-5)).toVar();
        const d = dot(r.add(best.xy).mul(0.5), n);
        out.assign(dot(v, v).greaterThan(1e-4).and(d.lessThan(out.z)).select(vec3(n.negate(), d), out));
      }
      return vec4(out, best.w);
    });
    const bent = vec2(noise(vec3(p.mul(1.7).add(seed.xy), 1)), noise(vec3(p.mul(1.7).add(seed.yz), 4))).mul(0.3)
      .add(vec2(noise(vec3(p.mul(6).add(seed.yx), 2)), noise(vec3(p.mul(6).add(seed.zx), 7))).mul(0.075)).mul(k.warp).toVar();
    const g = p.add(bent).mul(k.size).add(seed.xy).toVar();
    const big = plates(g, orbit.mul(0.07)).toVar();
    const small = plates(g.mul(2.3).add(9.1), orbit.mul(0.07)).toVar();
    // Heat wanders under the crust, so some seams burn while others go dull.
    const heat = noise(vec3(p.mul(0.75).add(seed.yz), seed.x.add(orbit.x.mul(0.45)))).add(noise(vec3(p.mul(1.6).add(seed.xz), orbit.y.mul(0.45))).mul(0.45)).toVar();
    const hot = clamp(mix(float(0.75), heat.mul(1.15).add(0.62), k.spread), 0.06, 1.25).mul(k.heat).toVar();
    const wide = k.open.mul(0.055).mul(hot.mul(0.9).add(0.25)).toVar();
    // Fine cracks only open where it is hottest.
    const fine = wide.mul(0.85).mul(smoothstep(0.55, 1.1, hot));
    const D = big.z.toVar(), D2 = small.z.div(2.3).toVar();
    const seam = min(D.div(wide), D2.div(fine.add(1e-3)).add(0.15).add(smoothstep(px.mul(2.2), px.mul(0.8), fine).mul(2))).toVar();

    const rock = (q: N) => fbm(4)(vec3(q.mul(3.4).add(big.w.mul(17)), 3)).mul(0.5).add(fbm(2)(vec3(q.mul(15), 8)).mul(0.1));
    const e = 0.006;
    const r0 = rock(p).toVar();
    const grad = vec2(rock(p.add(vec2(e, 0))).sub(r0), rock(p.add(vec2(0, e))).sub(r0)).div(e).mul(k.rough).mul(0.16).toVar();
    // Plates are rounded off toward their seams.
    const roll = exp(D.div(0.075).negate()).mul(1.5).toVar();
    const n = normalize(vec3(grad.negate().sub(big.xy.mul(roll)), 1)).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.7)).toVar();
    const lit = clamp(dot(n, L), 0, 1).toVar();
    const tone = r0.mul(0.09).mul(k.rough).add(big.w.mul(0.07)).add(0.03);
    const col = ramp(tone.add(lit.mul(0.1))).mul(lit.mul(1.1).add(0.18)).toVar();
    col.addAssign(mix(c[1], c[3], 0.25).mul(pow(lit, 6)).mul(0.1));
    // The seam's own light on the slopes that face it, and in the air above.
    const near = exp(D.div(wide.mul(2.6).add(0.02)).negate()).mul(hot).toVar();
    col.addAssign(c[2].mul(near).mul(clamp(dot(n.xy, big.xy).negate().mul(1.4).add(0.35), 0, 1.4)).mul(0.75));
    col.addAssign(mix(c[1], c[2], 0.6).mul(exp(D.div(wide.mul(6).add(0.04)).negate())).mul(hot).mul(0.16));
    // What shows through: brightest down the middle, with a skin that keeps breaking.
    const skin = noise(vec3(p.mul(7).add(bent.mul(9)), orbit.x.mul(0.5))).mul(0.5).add(noise(vec3(p.mul(17), orbit.y.mul(0.5))).mul(0.25)).toVar();
    const core = clamp(float(1).sub(seam), 0, 1).toVar();
    const melt = ramp(clamp(core.mul(0.62).mul(hot.mul(0.6).add(0.4)).add(0.42).add(skin.mul(0.16)), 0, 1)).mul(hot.mul(0.75).add(0.35));
    const soft = px.mul(1.2).div(wide).toVar();
    col.assign(mix(col, melt, smoothstep(max(soft, 0.12).add(1), float(1).sub(max(soft, 0.12)), seam)));
    return col.add(c[3].mul(pow(core, 3)).mul(hot).mul(0.35)).max(0).mul(float(1).add(abs(sin(big.w.mul(40))).mul(0.03)));
  },
};
