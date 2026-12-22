import { Break, Fn, If, Loop, abs, atan, clamp, cos, dot, exp, float, length, max, min, mix, normalize, pow, reflect, select, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * ShaderPaper's Torus Knot, marched. The nearest point on the curve is guessed from the bearing and
 * refined twice, so the cost does not grow with the knot. Sliding the curve makes the tube coil through itself.
 */
export const knot: ArtDef = {
  id: 'knot', name: 'Knot', line: 'One tube, no beginning, no end', loop: 14,
  params: [
    { id: 'coils', label: 'Coils', min: 3, max: 11, value: 3, step: 2 },
    { id: 'tube', label: 'Tube', min: 0.08, max: 0.3, value: 0.2, ends: ['Wire', 'Balloon'] },
    { id: 'spread', label: 'Spread', min: 0.18, max: 0.46, value: 0.34 },
    { id: 'tilt', label: 'Tilt', min: -1.3, max: 1.3, value: 0.45 },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.5, value: 1 },
    { id: 'sweep', label: 'Colour sweep', min: 0, max: 1.4, value: 0.8 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'tilt'],
  poses: { phone: { x: 0, y: -0.4, zoom: 0.86 }, desktop: { x: 0.45, y: 0, zoom: 0.84 }, ultrawide: { x: 1.05, y: 0, zoom: 0.86 } },
  presets: [
    { name: 'Hot glass', seed: 6, palette: ['#120206', '#8a0f10', '#f5400f', '#ff9d2e', '#fff0c9'] },
    { name: 'Bubblegum', seed: 18, palette: ['#2a0a5c', '#8a22d8', '#ff4fae', '#ffa3b8', '#fff3ec'], params: { tube: 0.25 } },
    { name: 'Kingfisher', seed: 29, palette: ['#03102e', '#0a45b0', '#12b0d8', '#7cf0c0', '#fdf6c4'], params: { coils: 5, tube: 0.135 } },
    { name: 'Sherbet', seed: 40, palette: ['#ff9466', '#ffae7d', '#ffcb9c', '#ffe7c7', '#fffaf0'], params: { coils: 7, tube: 0.1, tilt: 0.7 } },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.85)).toVar();
    const pale = smoothstep(0.15, 0.5, dot(c[0], vec3(0.33))).toVar();
    const BIG = 0.62;
    const calm = 0.72;
    const spin = (v0: N) => {
      const yz = rot2(v0.yz, k.tilt.add(orbit.y.mul(0.16)));
      const xz = rot2(vec2(v0.x, yz.y), orbit.x.mul(0.2));
      const xy = rot2(vec2(xz.x, yz.x), seed.x.mul(2));
      return vec3(xy.x, xy.y, xz.y);
    };
    const reach = k.spread.mul(0.72).toVar(), rate = k.coils.mul(0.5).toVar();
    /** x: distance to the tube, y: place along it. The knot passes every bearing twice, so try both and refine. */
    const map = Fn(([v]: N[]) => {
      const q = spin(v).toVar();
      const a = atan(q.y, q.x).toVar();
      const best = vec2(9, 0).toVar();
      for (const lap of [0, Math.PI * 2]) {
        const f = a.add(lap).toVar(), gap = vec3(0).toVar();
        for (let step = 0; step < 3; step++) {
          const u = f.mul(rate).add(go).toVar();
          const cu = cos(u).toVar(), su = sin(u).toVar(), cf = cos(f).toVar(), sf = sin(f).toVar();
          const ring = reach.mul(cu).add(BIG).toVar();
          gap.assign(q.sub(vec3(cf.mul(ring), sf.mul(ring), su.mul(reach))));
          if (step === 2) break;
          const climb = reach.mul(rate).toVar();
          const along = vec3(sf.mul(ring).negate().sub(cf.mul(su).mul(climb)), cf.mul(ring).sub(sf.mul(su).mul(climb)), cu.mul(climb)).toVar();
          f.addAssign(clamp(dot(gap, along).div(dot(along, along)), -0.5, 0.5));
        }
        const d = length(gap).toVar();
        If(d.lessThan(best.x), () => { best.assign(vec2(d, f)); });
      }
      return vec2(best.x.sub(k.tube).mul(calm), best.y);
    });
    const dist = (v: N) => map(v).x;
    const back = mix(mix(c[0], c[1], mix(float(0.5), float(0.85), pale)), c[0], smoothstep(0, 2, length(p.sub(vec2(0.1, 0.1))))).toVar();
    const lay = p.sub(vec2(L.x.mul(-0.16), float(-0.2))).toVar();
    back.mulAssign(exp(abs(length(lay).sub(BIG)).mul(-4.2)).mul(0.42).oneMinus());
    const col = back.toVar();
    const bound = float(BIG).add(k.spread.mul(0.72)).add(k.tube).add(0.03).toVar();
    If(length(p).lessThan(bound), () => {
      const t = float(0).toVar(), near = float(9).toVar(), best = float(0).toVar(), hit = float(0).toVar();
      Loop(120, () => {
        const d = dist(vec3(p, bound.sub(t))).toVar();
        If(d.lessThan(near), () => { near.assign(d); best.assign(t); });
        If(d.lessThan(0.0011), () => { hit.assign(1); Break(); });
        t.addAssign(d);
        If(t.greaterThan(bound.mul(2)), () => { Break(); });
      });
      // A ray that only grazes the tube is shaded where it came closest, which gives a clean edge.
      const pos = vec3(p, bound.sub(select(hit.greaterThan(0.5), t, best))).toVar();
      const e = 0.002;
      const g = vec3(dist(pos.add(vec3(e, 0, 0))).sub(dist(pos.sub(vec3(e, 0, 0)))), dist(pos.add(vec3(0, e, 0))).sub(dist(pos.sub(vec3(0, e, 0)))), dist(pos.add(vec3(0, 0, e))).sub(dist(pos.sub(vec3(0, 0, e)))));
      const n = normalize(g.add(vec3(0, 0, 1e-6))).toVar();
      const m = map(pos).toVar();
      const ao = float(0).toVar();
      Loop({ start: 1, end: 6, type: 'int', name: 'j' }, ({ j }: N) => { const h = float(j).mul(0.055); ao.addAssign(clamp(h.sub(dist(pos.add(n.mul(h))).div(calm)).div(h), 0, 1)); });
      const open = clamp(ao.mul(0.2).oneMinus(), 0, 1).toVar();
      const shadow = float(1).toVar(), w = float(0.05).toVar();
      Loop({ start: 0, end: 18, type: 'int', name: 'l' }, () => {
        const d = dist(pos.add(n.mul(0.01)).add(L.mul(w))).toVar();
        shadow.assign(min(shadow, clamp(d.div(calm).mul(5.5).div(w).add(0.1), 0, 1)));
        w.addAssign(clamp(d, 0.02, 0.12));
      });
      const wrap = dot(n, L).mul(0.5).add(0.5).toVar();
      const run = sin(m.y.add(seed.y)).mul(0.24).mul(k.sweep);
      const tone = float(0.4).add(run).add(wrap.mul(0.34)).toVar();
      const body = ramp(tone).mul(wrap.mul(0.78).add(0.3)).mul(shadow.mul(0.5).add(0.5)).mul(open.mul(0.75).add(0.25)).toVar();
      // A tall softbox and a cool floor, reflected.
      const r = reflect(vec3(0, 0, -1), n).toVar();
      const box = smoothstep(0.78, 0.9, dot(r, L)).mul(0.75).add(smoothstep(0.2, 0.95, dot(r, L)).mul(0.14));
      const fres = pow(float(1).sub(max(n.z, 0)), 3).toVar();
      body.addAssign(c[4].mul(box).mul(k.gloss).mul(0.62).mul(shadow.mul(0.7).add(0.3)));
      body.addAssign(ramp(r.y.mul(-0.3).add(0.55)).mul(fres).mul(k.gloss).mul(0.38).mul(open));
      const cover = mix(smoothstep(px.mul(1.3 * calm), 0, near), float(1), hit);
      col.assign(mix(back, body, cover));
    });
    return col;
  },
};
