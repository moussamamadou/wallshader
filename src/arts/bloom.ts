import { Break, If, Loop, abs, atan, clamp, cos, dot, exp, float, length, max, min, mix, normalize, pow, sin, smoothstep, vec3, type N } from '../engine/tsl';
import { hash11, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** A flower grown by phyllotaxis: petals are placed at the golden angle and resolved front to back, each shading the next. */
export const bloom: ArtDef = {
  id: 'bloom', name: 'Bloom', line: 'One flower, grown at the golden angle', loop: 16,
  params: [
    { id: 'petals', label: 'Petal count', min: 24, max: 120, value: 78, step: 1 },
    { id: 'open', label: 'Openness', min: 0.5, max: 1.6, value: 1, ends: ['Bud', 'Full'] },
    { id: 'width', label: 'Petal width', min: 0.35, max: 1.5, value: 0.92 },
    { id: 'point', label: 'Tip shape', min: 0, max: 1, value: 0.4, ends: ['Round', 'Pointed'] },
    { id: 'cup', label: 'Curvature', min: 0, max: 1.4, value: 0.85 },
    { id: 'vein', label: 'Vein detail', min: 0, max: 1, value: 0.4 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'open'],
  poses: { phone: { x: 0.12, y: -0.86, zoom: 1.06 }, desktop: { x: 0.55, y: -0.12, zoom: 1.1 }, ultrawide: { x: 1.3, y: -0.12, zoom: 1.15 } },
  presets: [
    { name: 'Dahlia', seed: 5, palette: ['#3a0420', '#b00e4f', '#ff3f5e', '#ff9a7a', '#ffe9d6'] },
    { name: 'Lotus', seed: 12, palette: ['#1a1250', '#5b3fd0', '#c77dff', '#ffb8e0', '#fff6ee'], params: { petals: 44, width: 1.25, point: 0.8 } },
    { name: 'Marigold', seed: 21, palette: ['#4a0d02', '#c23a05', '#ff8412', '#ffc23a', '#fff3c0'], params: { petals: 110, width: 0.8, point: 0.1 } },
    { name: 'Night cereus', seed: 32, palette: ['#021018', '#08405c', '#2aa6b8', '#b7f0dc', '#ffffff'], params: { petals: 60, width: 0.7, point: 1 } },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.8)).toVar();
    const r = length(p).toVar();
    const breathe = k.open.mul(sin(th).mul(0.035).mul(motion).add(1)).toVar();
    const spin = seed.x.add(sin(th).mul(0.05).mul(motion)).toVar();
    const col = vec3(0).toVar();
    const got = float(0).toVar();
    const occ = float(0).toVar();
    Loop(120, ({ i }: N) => {
      If(float(i).greaterThanEqual(k.petals), () => { Break(); });
      const f = float(i).add(1).toVar();
      const age = f.div(k.petals).toVar();
      const j = hash11(f.mul(3.7).add(seed.y)).sub(0.5).toVar();
      const a = f.mul(GOLDEN).add(spin).add(j.mul(0.14)).add(sin(th.add(f.mul(0.35))).mul(0.018).mul(motion)).toVar();
      const q = rot2(p, a.negate()).toVar();
      // Each petal is a leaf from just inside its ring to its tip.
      const tip = pow(age, 0.72).mul(1.55).mul(breathe).mul(j.mul(0.12).add(1)).add(0.05).toVar();
      const root = tip.mul(0.12).toVar();
      const len = tip.sub(root).toVar();
      const u = q.x.sub(root).div(len).toVar();
      const uc = clamp(u, 0, 1).toVar();
      const round = pow(sin(pow(uc, 0.82).mul(Math.PI)).max(0), mix(float(0.55), float(0.85), k.point));
      const taper = mix(float(1), pow(float(1).sub(uc), 0.45).mul(1.25), k.point);
      const half = len.mul(0.36).mul(k.width).mul(round).mul(taper).add(1e-4).toVar();
      const wave = sin(uc.mul(7).add(f)).mul(0.03).mul(uc);
      const v = q.y.div(half).add(wave).toVar();
      const side = abs(q.y).sub(half).toVar();
      const d = max(side, max(root.sub(q.x), q.x.sub(tip))).toVar();
      const m = smoothstep(px.mul(1.2), px.mul(-0.4), d).toVar();
      If(m.greaterThan(0.003), () => {
        const vv = clamp(v, -1, 1).toVar();
        // Cupped cross-section curling back at the tip.
        const nl = vec3(uc.sub(0.55).mul(1.15).add(smoothstep(0.75, 1, uc).mul(0.9)), vv.mul(k.cup).mul(-1.05), 1).toVar();
        const ribs = sin(vv.mul(13).add(noise(vec3(uc.mul(3), vv.mul(3), f)).mul(2.5))).mul(k.vein).mul(0.13).mul(float(1).sub(uc.mul(0.6)));
        nl.y.addAssign(ribs);
        const nr = rot2(nl.xy, a);
        const n = normalize(vec3(nr, nl.z)).toVar();
        const diff = dot(n, L).mul(0.5).add(0.5).toVar();
        const spec = pow(max(dot(n, normalize(L.add(vec3(0, 0, 1)))), 0), 28);
        const t = uc.mul(0.62).add(diff.mul(0.42)).sub(0.16).add(age.oneMinus().mul(0.05)).toVar();
        const petal = ramp(clamp(t, 0.02, 1)).mul(diff.mul(0.75).add(0.42)).toVar();
        // Light through thin petal edges.
        petal.addAssign(c[3].mul(pow(abs(vv), 5)).mul(0.13).mul(diff));
        petal.addAssign(c[4].mul(spec).mul(0.12));
        petal.addAssign(c[4].mul(smoothstep(0.93, 1, max(abs(vv), uc))).mul(0.1).mul(diff));
        const shade = exp(occ.mul(-1.35));
        const deep = mix(float(0.25), float(1), smoothstep(0.02, 0.5, uc.mul(len).add(age.mul(0.12))));
        const lit = petal.mul(mix(c[1].mul(0.35).add(0.08), vec3(1), shade)).mul(deep);
        const w = m.mul(float(1).sub(got));
        col.addAssign(lit.mul(w));
        got.addAssign(w);
      });
      If(got.greaterThan(0.99), () => { Break(); });
      // Soft contact shadow this petal throws on everything behind it, offset away from the light.
      const qs = rot2(p.add(L.xy.mul(tip.mul(0.05).add(0.012))), a.negate());
      const us = clamp(qs.x.sub(root).div(len), 0, 1);
      const hs = len.mul(0.36).mul(k.width).mul(pow(sin(pow(us, 0.82).mul(Math.PI)).max(0), 0.7)).mul(mix(float(1), pow(float(1).sub(us), 0.45).mul(1.25), k.point));
      const ds = max(abs(qs.y).sub(hs), max(root.sub(qs.x), qs.x.sub(tip)));
      occ.addAssign(smoothstep(tip.mul(0.085).add(0.012), tip.mul(-0.05), ds).mul(0.62));
    });
    const far = noise(vec3(p.mul(0.45).add(seed.xy), seed.z)).mul(0.5).add(0.5);
    const ground = mix(c[0].mul(0.55), c[1].mul(0.5), far.mul(smoothstep(2.6, 0.4, r)).mul(0.55)).toVar();
    ground.mulAssign(exp(min(occ, 3).mul(-0.5)));
    const ang = atan(p.y, p.x);
    ground.addAssign(c[1].mul(noise(vec3(cos(ang).mul(2), sin(ang).mul(2), r)).mul(0.03)));
    return col.add(ground.mul(float(1).sub(got)));
  },
};
