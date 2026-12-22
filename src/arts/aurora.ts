import { Fn, Loop, abs, clamp, exp, float, max, mix, normalize, pow, select, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { hash21, softNoise, stars } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Emission integrated through folded vertical curtains standing over a dark lake. */
export const aurora: ArtDef = {
  id: 'aurora', name: 'Aurora', line: 'Curtains of light over still water', loop: 18,
  params: [
    { id: 'curtains', label: 'Curtains', min: 0.4, max: 2.2, value: 1, ends: ['One', 'Many'] },
    { id: 'curl', label: 'Curl', min: 0, max: 2, value: 1 },
    { id: 'tall', label: 'Height', min: 0.3, max: 1.8, value: 1 },
    { id: 'rays', label: 'Rays', min: 0, max: 1, value: 0.6, ends: ['Veil', 'Pleated'] },
    { id: 'glow', label: 'Glow', min: 0.3, max: 1.8, value: 1 },
    { id: 'lake', label: 'Reflection', min: 0, max: 1, value: 0.7 },
    { id: 'tilt', label: 'Look up', min: -0.3, max: 0.7, value: 0.12 },
  ],
  grab: ['curl', 'tilt'],
  poses: { phone: { x: 0, y: -1.1, zoom: 1 }, desktop: { x: 0, y: -0.55, zoom: 0.92 }, ultrawide: { x: 0, y: -0.55, zoom: 0.92 } },
  presets: [
    { name: 'Tromsø', seed: 44, palette: ['#020817', '#0a2a5e', '#12d18e', '#7dffb0', '#f26bff'] },
    { name: 'Solar storm', seed: 12, palette: ['#0a0216', '#3a0a5e', '#ff2e63', '#ffa25e', '#ff3fc8'], params: { tall: 1.35, curtains: 1.2 } },
    { name: 'Polar blue', seed: 18, palette: ['#01030f', '#0b1c6e', '#1f7dff', '#6fe6ff', '#8a4dff'], params: { rays: 0.85 } },
    { name: 'Veil', seed: 30, palette: ['#050311', '#23135e', '#8a4dff', '#ff8ae0', '#ff4f9a'], params: { rays: 0.2, curl: 1.4 } },
  ],
  build: ({ p, orbit, seed, k, c }) => {
    const y0 = p.y.sub(k.tilt.mul(-1)).toVar();
    const below = select(y0.lessThan(0), float(1), float(0)).toVar();
    const rip = softNoise(vec3(p.x.mul(3), float(1).div(abs(y0).add(0.04)).mul(1.6), orbit.x.mul(0.3).add(seed.x))).mul(0.05);
    const yy = mix(y0, y0.negate().add(rip), below).max(0.0015).toVar();
    const xx = p.x.add(rip.mul(below).mul(0.8)).toVar();
    const rd = normalize(vec3(xx.mul(0.62), yy.mul(0.62), 1)).toVar();

    const sheet = Fn(([q]: N[]) => {
      const a = softNoise(vec3(q.mul(0.34).add(seed.xy).add(orbit.mul(0.09)), seed.z)).mul(1.15).mul(k.curl);
      const b = softNoise(vec3(q.mul(vec2(0.95, 0.6)).add(seed.yz).sub(orbit.mul(0.12)), seed.x)).mul(0.42).mul(k.curl);
      const v = q.y.sub(2.5).mul(0.5).add(q.x.mul(0.2)).add(a).add(b).mul(k.curtains).toVar();
      const line = abs(sin(v.mul(1.7))).toVar();
      const body = exp(line.mul(-13)).add(exp(line.mul(-3.6)).mul(0.13));
      const gate = smoothstep(-0.35, 0.45, softNoise(vec3(q.mul(0.23).add(seed.zx), orbit.y.mul(0.1))));
      return body.mul(gate.mul(0.7).add(0.3));
    });
    const jitter = hash21(p.mul(913.7).add(5)).toVar();
    const sum = vec3(0).toVar();
    const STEPS = 46;
    Loop(STEPS, ({ i }: N) => {
      const f = float(i).add(jitter).div(STEPS).toVar();
      const alt = f.mul(f).mul(k.tall).mul(2.9).toVar();
      const t = float(0.92).add(alt).div(rd.y.add(0.05)).toVar();
      const q = rd.xz.mul(t).toVar();
      const d = sheet(q).toVar();
      // Pleats: fine modulation along the sheet, carried straight up the field lines.
      const pleat = softNoise(vec3(q.x.mul(5.5).add(q.y.mul(1.5)), seed.y.add(orbit.y.mul(0.25)), q.y.mul(2.2))).mul(0.5).add(0.5);
      d.mulAssign(mix(float(1), pow(pleat, 1.6).mul(2.1), k.rays));
      const h = alt.div(k.tall).mul(0.8).toVar();
      const fall = smoothstep(0, 0.05, h).mul(exp(h.mul(-1.35)));
      const hue = mix(mix(c[3], c[2], smoothstep(0.02, 0.22, h)), c[4], smoothstep(0.3, 1.05, h));
      const dist = exp(t.mul(-0.1)).mul(1.35).mul(smoothstep(13, 5, t));
      sum.addAssign(hue.mul(d).mul(fall).mul(dist).mul(f.mul(0.9).add(0.16)));
    });
    sum.mulAssign(k.glow.mul(0.72));
    const skyT = clamp(yy.mul(0.42), 0, 1);
    const sky = mix(c[1].mul(0.62), c[0], pow(skyT, 0.55)).toVar();
    sky.addAssign(c[2].mul(exp(yy.mul(-3.4))).mul(0.09).mul(k.glow));
    const st = stars(vec2(xx, yy).add(seed.xy), 5, 0.026, 0.4).add(stars(vec2(xx, yy).add(seed.yz), 15, 0.05, 0.3).mul(0.3));
    sky.addAssign(vec3(0.85, 0.93, 1).mul(st).mul(smoothstep(0.02, 0.4, yy)).mul(mix(float(0.9), float(0.1), below)));
    const col = sky.add(sum).toVar();
    // Ranges on the far shore.
    const ridge = (f: number, o: number) => softNoise(vec3(xx.mul(f).add(seed.x).add(o), o, 0)).mul(0.55).add(softNoise(vec3(xx.mul(f * 3.1).add(o), o, 4)).mul(0.22)).add(softNoise(vec3(xx.mul(f * 9.7), o, 8)).mul(0.07));
    const r1 = ridge(0.9, 3).mul(0.2).add(0.15), r2 = ridge(1.5, 11).mul(0.12).add(0.06);
    const e = 0.0025;
    col.assign(mix(col, mix(c[0], c[1], 0.42).mul(0.6).add(sum.mul(0.02)), smoothstep(e, -e, yy.sub(r1))));
    col.assign(mix(col, c[0].mul(0.55), smoothstep(e, -e, yy.sub(r2))));
    const water = col.mul(k.lake.mul(0.72)).mul(exp(yy.mul(-0.42))).add(c[0].mul(0.35));
    const shore = exp(abs(y0).mul(-70)).mul(0.05);
    return mix(col, water, below).add(max(c[2], 0).mul(shore));
  },
};
