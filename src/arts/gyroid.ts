import { Fn, Loop, Break, If, abs, clamp, cos, dot, exp, float, length, max, mix, normalize, pow, reflect, sin, smoothstep, sqrt, vec2, vec3, type N } from '../engine/tsl';
import { rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** ShaderPaper's Gyroid: a sphere carved out of a triply periodic surface, which here flows through it. */
export const gyroid: ArtDef = {
  id: 'gyroid', name: 'Gyroid', line: 'A sphere cut from an endless surface', loop: 16,
  params: [
    { id: 'cells', label: 'Openings', min: 3, max: 8.5, value: 5.2, ends: ['Large', 'Small'] },
    { id: 'walls', label: 'Walls', min: 0.12, max: 0.95, value: 0.46, ends: ['Thin', 'Thick'] },
    { id: 'glow', label: 'Inner light', min: 0, max: 1.6, value: 0.8 },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.5, value: 0.7 },
    { id: 'tilt', label: 'Tilt', min: -1.2, max: 1.2, value: 0.4 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.1 },
  ],
  grab: ['light', 'tilt'],
  poses: { phone: { x: 0, y: -0.42, zoom: 0.9 }, desktop: { x: 0.45, y: 0, zoom: 0.86 }, ultrawide: { x: 1.05, y: 0, zoom: 0.88 } },
  presets: [
    { name: 'Marigold', seed: 5, palette: ['#120305', '#7a1408', '#f0530f', '#ffab2e', '#ffeab8'] },
    { name: 'Coral reef', seed: 17, palette: ['#04122e', '#0b4fa0', '#ff4f6d', '#ff9e80', '#fff0e0'], params: { cells: 4.2, walls: 0.6 } },
    { name: 'Uranium', seed: 28, palette: ['#02120f', '#07594a', '#17c37b', '#b8f04a', '#fbffd6'], params: { glow: 1.3 } },
    { name: 'Orchid shell', seed: 36, palette: ['#7a4fc4', '#a57be6', '#e39af0', '#ffc9e4', '#fff8fb'], params: { cells: 6.4, walls: 0.36 } },
  ],
  build: ({ p, px, th, motion, orbit, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.75)).toVar();
    const turn = (v0: N) => {
      const yz = rot2(v0.yz, k.tilt.add(orbit.y.mul(0.12)));
      const v = vec3(v0.x, yz.x, yz.y);
      const xz = rot2(v.xz, seed.x.add(orbit.x.mul(0.22)));
      return vec3(xz.x, v.y, xz.y);
    };
    const field = Fn(([v]: N[]) => {
      const q = turn(v).mul(k.cells).add(vec3(0, go, 0)).add(seed.yzx).toVar();
      return dot(sin(q), cos(q.yzx));
    });
    const wall = (v: N) => abs(field(v)).sub(k.walls).div(k.cells).mul(0.56);
    const map = Fn(([v]: N[]) => max(length(v).sub(1), wall(v)));
    const pale = smoothstep(0.15, 0.5, dot(c[0], vec3(0.33))).toVar();
    const r = length(p).toVar();
    const back = mix(mix(c[0], c[1], mix(float(0.55), float(0.9), pale)), c[0], smoothstep(0, 1.9, length(p.sub(vec2(0.1, 0.15))))).toVar();
    // Contact shade under the sphere, so it sits in the room.
    back.mulAssign(exp(length(p.sub(vec2(0, -1.12)).mul(vec2(1, 5))).mul(-2.2)).mul(0.5).oneMinus());
    const col = back.toVar();
    If(r.lessThan(1.004), () => {
      const rd = vec3(0, 0, -1);
      const z = sqrt(max(float(1).sub(r.mul(r)), 0)).toVar();
      const t = float(0).toVar(), hit = float(0).toVar();
      const far = z.mul(2).toVar();
      Loop(72, () => {
        const d = wall(vec3(p, z.sub(t))).toVar();
        If(d.lessThan(0.0012), () => { hit.assign(1); Break(); });
        t.addAssign(max(d, 0.0025));
        If(t.greaterThan(far), () => { Break(); });
      });
      const pos = vec3(p, z.sub(t)).toVar();
      const cut = smoothstep(0.012, 0.002, t).toVar(); // on the skin of the sphere
      const e = 0.0025;
      const g = vec3(wall(pos.add(vec3(e, 0, 0))).sub(wall(pos.sub(vec3(e, 0, 0)))), wall(pos.add(vec3(0, e, 0))).sub(wall(pos.sub(vec3(0, e, 0)))), wall(pos.add(vec3(0, 0, e))).sub(wall(pos.sub(vec3(0, 0, e))))).toVar();
      const inner = normalize(g.add(vec3(0, 0, 1e-5)));
      const n = normalize(mix(inner, normalize(pos), cut)).toVar();
      const ao = float(0).toVar();
      Loop({ start: 1, end: 6, type: 'int', name: 'j' }, ({ j }: N) => { const h = float(j).mul(0.05); ao.addAssign(clamp(h.sub(map(pos.add(n.mul(h)))).div(h), 0, 1)); });
      const open = clamp(ao.mul(0.17).oneMinus(), 0, 1).toVar();
      const depth = clamp(t.div(1.5), 0, 1).toVar();
      const dif = clamp(dot(n, L), 0, 1).toVar();
      const wrap = dot(n, L).mul(0.5).add(0.5).toVar();
      const skin = ramp(wrap.mul(0.36).add(0.58)).mul(dif.mul(0.62).add(0.52));
      const cave = ramp(wrap.mul(0.5).add(0.04)).mul(open.mul(0.8).add(0.2)).mul(depth.mul(0.8).oneMinus()).mul(wrap.mul(0.7).add(0.4));
      const body = mix(cave, skin, cut).toVar();
      body.addAssign(ramp(0.6).mul(exp(length(pos).mul(-2.3))).mul(k.glow).mul(0.75).mul(cut.oneMinus()));
      const spec = pow(max(dot(reflect(rd, n), L), 0), mix(float(26), float(12), cut));
      body.addAssign(c[4].mul(spec).mul(k.gloss).mul(mix(float(0.55), float(0.32), cut)).mul(open));
      body.mulAssign(smoothstep(1, 0.86, r).mul(0.4).add(0.6));
      // Bevel where the skin meets an opening.
      const rim = smoothstep(0.03, 0, wall(pos.add(vec3(0, 0, 0))).abs()).mul(cut);
      body.addAssign(c[4].mul(rim).mul(0.06));
      const behind = mix(back.mul(0.55), ramp(0.35), exp(r.mul(-2.4)).mul(k.glow).mul(0.6));
      const inside = mix(behind, body, hit);
      col.assign(mix(back, inside, smoothstep(1, float(1).sub(px.mul(1.6)), r)));
    });
    return col;
  },
};
