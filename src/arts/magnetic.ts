import { Fn, Loop, abs, clamp, cos, dot, exp, float, floor, int, length, max, mix, normalize, pow, sin, smoothstep, sqrt, vec2, vec3, type N } from '../engine/tsl';
import { hash21, hash22, softNoise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * Iron filings. Each cell of a jittered lattice holds a lit steel needle that reads the field
 * at its own position, turns to follow it, stands up near the poles and drops a shadow.
 */
export const magnetic: ArtDef = {
  id: 'magnetic', name: 'Magnetic', line: 'Thousands of filings finding north', loop: 12,
  params: [
    { id: 'count', label: 'Filings', min: 12, max: 46, value: 26, ends: ['Coarse', 'Fine'] },
    { id: 'length', label: 'Length', min: 0.4, max: 1.8, value: 1.15 },
    { id: 'weight', label: 'Weight', min: 0.05, max: 0.32, value: 0.15 },
    { id: 'poles', label: 'Poles', min: 2, max: 5, value: 3, step: 1 },
    { id: 'spread', label: 'Spread', min: 0.3, max: 1.6, value: 0.95 },
    { id: 'stand', label: 'Rise', min: 0, max: 1, value: 0.6, ends: ['Lying', 'Standing'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.3 },
  ],
  grab: ['light', 'spread'],
  poses: { phone: { x: 0, y: -0.2, zoom: 0.9 }, desktop: { x: 0, y: 0, zoom: 0.8 } },
  presets: [
    { name: 'Signal', seed: 3, palette: ['#d81e05', '#f23a10', '#1a0503', '#ffb199', '#fff3ea'] },
    { name: 'Graphite', seed: 10, palette: ['#101113', '#1b1d20', '#6d747c', '#d4d8dc', '#ffffff'], params: { count: 32 } },
    { name: 'Cobalt field', seed: 18, palette: ['#0522b8', '#1038f0', '#ff5a1f', '#ffc49a', '#ffffff'], params: { poles: 4 } },
    { name: 'Salt', seed: 28, palette: ['#e9e4d8', '#f6f2e8', '#15171c', '#4a5160', '#ffffff'], params: { count: 30, weight: 0.12 } },
  ],
  build: ({ p, px, th, motion, seed, k, c }) => {
    const pole = (i: N) => {
      const f = float(i);
      const a = f.mul(2.4).add(seed.x);
      const home = vec2(cos(a).mul(0.62), sin(a).mul(1.05)).mul(k.spread);
      return home.add(vec2(cos(th.add(f.mul(2.1))), sin(th.add(f.mul(1.3)))).mul(0.16).mul(motion));
    };
    const field = Fn(([q]: N[]) => {
      const b = vec2(0.05, 0.12).toVar();
      const near = float(0).toVar();
      Loop(int(k.poles), ({ i }: N) => {
        const d = q.sub(pole(i)).toVar();
        const r2 = dot(d, d).add(0.012).toVar();
        const s = float(1).sub(float(i).mod(2).mul(2));
        b.addAssign(d.div(r2).mul(s));
        near.addAssign(exp(r2.mul(-7)));
      });
      return vec3(b, near);
    });
    const n = k.count.div(2).toVar();
    const g = p.mul(n).toVar();
    const base = floor(g).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.9)).toVar();
    const here = field(p).toVar();
    // Bed: powder tone, very slightly brighter where the field gathers.
    const bed = mix(c[0], c[1], clamp(here.z.mul(0.9).add(softNoise(vec3(p.mul(0.7), seed.y)).mul(0.25)).add(0.35), 0, 1)).toVar();
    bed.mulAssign(softNoise(vec3(p.mul(170), 1)).mul(0.03).add(1));
    const col = bed.toVar();
    const shadow = float(0).toVar();
    const top = float(-1).toVar();
    const needle = vec3(0).toVar();
    const cover = float(0).toVar();
    const aa = px.mul(n).mul(1.1);
    Loop({ start: 0, end: 5, type: 'int', name: 'row' }, ({ row }: N) => {
      Loop({ start: 0, end: 5, type: 'int', name: 'col' }, ({ col: column }: N) => {
        const id = base.add(vec2(float(column).sub(2), float(row).sub(2))).toVar();
        const h = hash22(id.add(seed.xy.floor())).toVar();
        const at = id.add(0.5).add(h.sub(0.5).mul(0.9)).toVar();
        const F = field(at.div(n)).toVar();
        const mag = length(F.xy).toVar();
        const dir = F.xy.div(max(mag, 1e-4)).toVar();
        const shake = h.x.sub(0.5).mul(float(0.7).div(mag.add(1)));
        dir.assign(normalize(dir.add(vec2(dir.y.negate(), dir.x).mul(shake))));
        const rise = clamp(F.z.mul(1.1), 0, 1).mul(k.stand).toVar();
        const len = k.length.mul(h.y.mul(0.5).add(0.72)).mul(float(1).sub(rise.mul(0.35))).mul(clamp(mag.mul(0.35).add(0.45), 0, 1)).toVar();
        const wide = k.weight.mul(h.x.mul(0.4).add(0.8)).mul(rise.mul(0.5).add(1)).toVar();
        const cap = (q: N) => {
          const d = q.sub(at);
          const u = clamp(dot(d, dir), len.negate(), len).toVar();
          const taper = float(1).sub(pow(abs(u.div(len)), 2.2).mul(0.75));
          return vec3(length(d.sub(dir.mul(u))).sub(wide.mul(taper)), u.div(len), dot(d, vec2(dir.y.negate(), dir.x)).div(wide.mul(taper)));
        };
        const s = cap(g.add(L.xy.mul(wide.mul(0.9).add(rise.mul(0.7)).add(0.12)))).x;
        shadow.assign(max(shadow, smoothstep(rise.mul(0.25).add(0.2), -0.05, s).mul(0.62)));
        const e = cap(g).toVar();
        const m = smoothstep(aa, aa.negate(), e.x).toVar();
        const z = hash21(id.add(11)).add(rise.mul(1.5)).toVar();
        const v = clamp(e.z, -1, 1).toVar();
        const nn = normalize(vec3(vec2(dir.y.negate(), dir.x).mul(v).add(dir.mul(e.y).mul(rise.mul(0.7).add(0.12))), sqrt(max(float(1).sub(v.mul(v)), 0)).add(0.15))).toVar();
        const diff = max(dot(nn, L), 0).toVar();
        const spec = pow(max(dot(nn, normalize(L.add(vec3(0, 0, 1)))), 0), 26);
        const steel = mix(c[2].mul(0.3), c[2], diff).add(c[3].mul(pow(diff, 3)).mul(0.5)).add(c[4].mul(spec).mul(0.95)).toVar();
        steel.assign(mix(steel, steel.mul(0.6).add(c[1].mul(0.22)), pow(abs(v), 3).mul(0.6)));
        const over = m.mul(smoothstep(-0.02, 0.02, z.sub(top)));
        needle.assign(mix(needle, steel, over));
        top.assign(mix(top, z, smoothstep(0.4, 0.6, over)));
        cover.assign(max(cover, m));
      });
    });
    col.mulAssign(mix(vec3(1), vec3(0.2, 0.16, 0.26), shadow));
    return mix(col, needle, cover);
  },
};
