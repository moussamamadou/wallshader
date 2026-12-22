import { Fn, If, Loop, abs, clamp, cos, cross, dot, exp, float, length, max, min, mix, normalize, pow, reflect, refract, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { hash11, noise, softNoise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const COUNT = 17;

/**
 * Hexagonal crystals solved exactly, not marched: each is an intersection of twelve half-spaces, so
 * the ray gives both the face it enters and the face it leaves, which is what makes them read as clear.
 */
export const frost: ArtDef = {
  id: 'frost', name: 'Frost', line: 'Clear crystal, grown towards the light', loop: 18,
  params: [
    { id: 'length', label: 'Growth', min: 0.5, max: 1.5, value: 1 },
    { id: 'girth', label: 'Girth', min: 0.4, max: 1.7, value: 1 },
    { id: 'fan', label: 'Fan', min: 0.15, max: 1.3, value: 0.72, ends: ['Upright', 'Burst'] },
    { id: 'clear', label: 'Clarity', min: 0, max: 1, value: 0.68, ends: ['Milky', 'Clear'] },
    { id: 'split', label: 'Prism', min: 0, max: 1, value: 0.5 },
    { id: 'edge', label: 'Edge light', min: 0, max: 1.4, value: 0.7 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2 },
  ],
  grab: ['light', 'fan'],
  poses: { phone: { x: 0, y: -2.35, zoom: 1.75, turn: 0.12 }, desktop: { x: 0.35, y: -1.95, zoom: 1.6, turn: 0.18 }, ultrawide: { x: 1, y: -1.95, zoom: 1.6, turn: 0.18 } },
  presets: [
    { name: 'Glacier', seed: 6, palette: ['#04122e', '#0f4fa8', '#3fb4f0', '#b5ecff', '#ffffff'] },
    { name: 'Amethyst', seed: 13, palette: ['#14042e', '#5a1fb0', '#b44dff', '#ff9adf', '#fff4fb'], params: { clear: 0.55 } },
    { name: 'Citrine', seed: 22, palette: ['#2a0a06', '#b8400c', '#ff9320', '#ffd76a', '#fffbe6'], params: { fan: 0.95 } },
    { name: 'Rose quartz', seed: 35, palette: ['#b56a86', '#e59ab0', '#f7c1cb', '#fde4e4', '#ffffff'], params: { clear: 0.4, edge: 1 } },
  ],
  build: ({ p, s, ext, th, motion, seed, k, ramp, c }) => {
    const rd = normalize(vec3(p.x.mul(0.1), p.y.mul(0.1).add(0.04), -1)).toVar();
    const ro = vec3(p, 4).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.7)).toVar();
    const pale = smoothstep(0.15, 0.5, dot(c[0], vec3(0.33))).toVar();

    const env = Fn(([d]: N[]) => {
      const y = dot(d, vec3(L.xy.mul(0.7), 0.25)).toVar();
      const facet = sin(d.x.mul(5.5).add(seed.x)).mul(sin(d.y.mul(4.5).add(seed.y))).mul(0.14);
      const t = clamp(y.mul(0.52).add(0.44).add(facet), 0, 1);
      const col = ramp(smoothstep(0.08, 0.95, t)).mul(t.mul(0.9).add(0.35)).toVar();
      col.addAssign(c[4].mul(pow(max(dot(d, L), 0), 14)).mul(1.1));
      return col;
    });

    const y = s.y.div(ext.y).mul(0.5).add(0.5);
    const back = mix(c[0].mul(mix(float(0.55), float(1), pale)), mix(c[0], c[1], 0.72), smoothstep(1.05, -0.15, y.add(noise(vec3(p.mul(0.4), seed.z)).mul(0.22)))).toVar();
    back.addAssign(c[2].mul(exp(length(p.sub(vec2(0, 0.55))).mul(-1.25))).mul(mix(float(0.34), float(0.1), pale)));

    // Nearest crystal and the one behind it.
    const t1 = float(99).toVar(), t2 = float(99).toVar();
    const c1 = vec3(0).toVar(), c2 = vec3(0).toVar();
    const a1 = float(0).toVar(), a2 = float(0).toVar();
    Loop(COUNT, ({ i }: N) => {
      const f = float(i).toVar();
      const h = vec3(hash11(f.mul(5.3).add(seed.x)), hash11(f.mul(9.1).add(seed.y).add(3)), hash11(f.mul(13.7).add(seed.z).add(8))).toVar();
      const rank = f.div(COUNT).toVar(); // 0 = the tall central ones
      const lean = f.mul(2.399).add(h.x);
      const spread = rank.mul(0.9).add(0.12).mul(k.fan).mul(h.y.mul(0.5).add(0.7)).toVar();
      const sway = sin(th.add(f.mul(1.7))).mul(0.018).mul(motion);
      const ax = normalize(vec3(cos(lean).mul(spread).mul(1.25).add(sway), 1, sin(lean).mul(spread).mul(0.8).add(0.12))).toVar();
      const ux = normalize(cross(ax, vec3(0.13, 0.05, 1))).toVar();
      const vx = cross(ux, ax).toVar();
      const len = mix(float(2.35), float(0.75), pow(rank, 0.7)).mul(h.z.mul(0.35).add(0.8)).mul(k.length).toVar();
      const rad = mix(float(0.3), float(0.13), rank).mul(h.x.mul(0.6).add(0.7)).mul(k.girth).toVar();
      const base = vec3(cos(lean).mul(rank).mul(0.45), h.y.mul(0.1).sub(0.12), sin(lean).mul(rank).mul(0.4)).toVar();
      const o = ro.sub(base).toVar();
      const O = vec3(dot(o, ux), dot(o, vx), dot(o, ax)).toVar();
      const D = vec3(dot(rd, ux), dot(rd, vx), dot(rd, ax)).toVar();
      const tn = float(-99).toVar(), tm = float(-99).toVar(), tf = float(99).toVar(), tg = float(99).toVar();
      const nn = vec3(0, 0, 1).toVar(), nf = vec3(0, 0, 1).toVar();
      const twist = h.z.mul(1.05).toVar();
      Loop({ start: 0, end: 12, type: 'int', name: 'j' }, ({ j }: N) => {
        const g = float(j).toVar();
        const tipFace = g.greaterThan(5.5).toVar();
        const ang = g.mod(6).mul(Math.PI / 3).add(twist).toVar();
        const irregular = hash11(g.mul(3.1).add(f.mul(7.7)).add(seed.x)).toVar();
        const side = vec3(cos(ang), sin(ang), 0);
        const slope = normalize(vec3(cos(ang), sin(ang), 0.62));
        const n = tipFace.select(slope, side).toVar();
        const w = tipFace.select(slope.z.mul(len).add(irregular.sub(0.5).mul(rad).mul(0.75)), rad.mul(irregular.mul(0.34).add(0.82))).toVar();
        const dn = dot(D, n).toVar();
        const t = w.sub(dot(O, n)).div(dn).toVar();
        If(dn.lessThan(0), () => {
          If(t.greaterThan(tn), () => { tm.assign(tn); tn.assign(t); nn.assign(n); }).Else(() => { tm.assign(max(tm, t)); });
        }).Else(() => {
          If(t.lessThan(tf), () => { tg.assign(tf); tf.assign(t); nf.assign(n); }).Else(() => { tg.assign(min(tg, t)); });
        });
      });
      If(tf.greaterThan(tn).and(tn.greaterThan(0)).and(tn.lessThan(t2)), () => {
        const toWorld = (v: N) => ux.mul(v.x).add(vx.mul(v.y)).add(ax.mul(v.z));
        const n1 = toWorld(nn).toVar(), n2 = toWorld(nf).toVar();
        const thick = tf.sub(tn).toVar();
        const hit = ro.add(rd.mul(tn)).toVar();
        const along = O.z.add(D.z.mul(tn)).div(len).toVar();
        const inside = refract(rd, n1, float(1 / 1.45)).toVar();
        const bounce = reflect(inside, n2).toVar();
        const sp = k.split.mul(0.09);
        const through = vec3(env(bounce.add(n2.mul(sp))).x, env(bounce).y, env(bounce.sub(n2.mul(sp))).z).toVar();
        // Depth of colour comes from path length through the crystal.
        const body = through.mul(mix(vec3(1), ramp(0.62).add(0.12), clamp(thick.mul(1.7), 0, 1))).toVar();
        const cloud = softNoise(hit.mul(vec3(6, 2.3, 6)).add(f)).mul(0.5).add(0.5);
        const milk = clamp(smoothstep(0.62, -0.05, along).mul(0.55).add(cloud.mul(cloud).mul(0.55)).mul(float(1.25).sub(k.clear)), 0, 0.9).toVar();
        const lit = dot(n1, L).mul(0.5).add(0.5).toVar();
        body.assign(mix(body, ramp(lit.mul(0.55).add(0.35)), milk));
        const fres = pow(float(1).sub(abs(dot(n1, rd))), 4).mul(0.8).add(0.07);
        body.addAssign(env(reflect(rd, n1)).mul(fres).mul(0.9));
        body.mulAssign(lit.mul(1.05).add(0.22));
        const spec = pow(max(dot(reflect(rd, n1), L), 0), 40);
        body.addAssign(c[4].mul(spec).mul(0.8));
        const e1 = exp(tn.sub(tm).mul(-110)), e2 = exp(tg.sub(tf).mul(-90));
        body.addAssign(c[4].mul(e1.mul(0.55).add(e2.mul(0.22))).mul(k.edge));
        body.mulAssign(mix(float(0.12), float(1), smoothstep(0.05, 0.7, along)));
        const alpha = clamp(mix(float(0.97), float(0.62), k.clear).add(milk.mul(0.4)).add(thick.mul(0.35)).add(e1.mul(0.4)), 0, 1);
        If(tn.lessThan(t1), () => {
          t2.assign(t1); c2.assign(c1); a2.assign(a1);
          t1.assign(tn); c1.assign(body); a1.assign(alpha);
        }).Else(() => { t2.assign(tn); c2.assign(body); a2.assign(alpha); });
      });
    });
    const col = mix(mix(back, c2, a2), c1, a1).toVar();
    // Cold light bleeding up from the root of the cluster.
    col.addAssign(c[2].mul(exp(length(p.sub(vec2(0, 0.1))).mul(-2.1))).mul(mix(float(0.3), float(0.08), pale)));
    return col;
  },
};
