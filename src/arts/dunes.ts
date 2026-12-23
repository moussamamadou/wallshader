import { Break, Fn, If, Loop, abs, clamp, cos, dot, exp, float, length, max, min, mix, normalize, pow, sin, sqrt, smoothstep, vec2, vec3, vec4, type N } from '../engine/tsl';
import { fbm, noise, softNoise, stars } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Marched terrain with wind-sharpened crests: long windward slopes, steep slip faces, true cast shadows. */
export const dunes: ArtDef = {
  id: 'dunes', name: 'Dunes', line: 'Wind-cut sand at the last hour', loop: 20,
  params: [
    { id: 'height', label: 'Height', min: 0.2, max: 1.4, value: 0.8 },
    { id: 'wind', label: 'Wind', min: 0, max: 1.5, value: 0.8, ends: ['Straight', 'Winding'] },
    { id: 'crest', label: 'Crest', min: 0, max: 1, value: 0.8, ends: ['Worn', 'Sharp'] },
    { id: 'ripple', label: 'Ripples', min: 0, max: 1, value: 0.45 },
    { id: 'haze', label: 'Haze', min: 0, max: 1, value: 0.5 },
    { id: 'low', label: 'Sun height', min: 0.06, max: 0.9, value: 0.3, ends: ['Dusk', 'Noon'] },
    { id: 'light', label: 'Sun bearing', min: -3.14, max: 3.14, value: -0.6 },
  ],
  grab: ['light', 'low'],
  poses: { phone: { x: 0, y: -0.55, zoom: 1 }, desktop: { x: 0, y: -0.02, zoom: 0.9 }, ultrawide: { x: 0, y: 0.05, zoom: 0.95 } },
  presets: [
    { name: 'Last hour', seed: 7, palette: ['#2c0f4a', '#a3265f', '#ff6a3d', '#ffb469', '#ffe9c9'] },
    { name: 'White sands', seed: 15, palette: ['#3b4a80', '#8296cf', '#d9c8dc', '#ffdcc8', '#fff9f0'], params: { ripple: 0.7, low: 0.36 } },
    { name: 'Oxide', seed: 20, palette: ['#1a0406', '#7d1410', '#e23f14', '#ff8f3a', '#ffd9a0'], params: { height: 1.05, low: 0.2 } },
    { name: 'Moonfield', seed: 34, palette: ['#02040f', '#10205c', '#3a62c4', '#9dc0ff', '#f4f8ff'], params: { haze: 0.35, low: 0.34 } },
  ],
  build: ({ p, px, s, th, orbit, motion, seed, k, ramp, c }) => {
    const ground = Fn(([q]: N[]) => {
      const w = softNoise(vec3(q.mul(vec2(0.14, 0.2)).add(seed.xy), 1.3)).toVar();
      const w2 = softNoise(vec3(q.mul(0.45).add(seed.yz), 7.7)).toVar();
      // Crests run away from the viewer and meander, so their S-curves lead the eye in.
      const v = q.x.mul(0.62).add(q.y.mul(0.17)).add(w.mul(2.6).add(w2.mul(0.5)).add(sin(q.y.mul(0.62).add(seed.x)).mul(0.5)).mul(k.wind)).toVar();
      const ridge = (t: N, sharp: N) => {
        const m = abs(sin(t)); // pinched where it reaches zero
        const worn = mix(sqrt(m.mul(m).add(0.05)), m, sharp);
        return pow(clamp(float(1).sub(worn), 0, 1), 1.18);
      };
      const amp = softNoise(vec3(q.mul(0.16).add(seed.zx), 5.1)).mul(0.62).add(0.92);
      const big = ridge(v, k.crest).mul(amp).mul(1.75);
      const small = ridge(v.mul(1.7).add(q.y.mul(0.8)).add(w2.mul(1.2)).add(1.1), k.crest).mul(0.34);
      return max(big, small.add(big.mul(0.35))).add(w.mul(0.25)).mul(k.height);
    }).setLayout({ name: 'ground', type: 'float', inputs: [{ name: 'q', type: 'vec2' }] });
    const ro = vec3(seed.z.mul(0.3), 2.35, 0).toVar();
    const az = k.light.add(sin(th).mul(0.32).mul(motion)).toVar();
    const L = normalize(vec3(cos(az), k.low, sin(az).mul(0.75).add(0.2))).toVar();
    /** How wide one pixel is at a distance of one. */
    const cone = px.mul(0.42).toVar();

    /** The picture along one ray. The fourth value says whether an edge passes close enough to need more rays. */
    const look = Fn(([p]: N[]) => {
      const rd = normalize(vec3(p.x.mul(0.42), p.y.mul(0.42).add(-0.06), 1)).toVar();
      const over = (t: N) => { const q = ro.add(rd.mul(t)); return q.y.sub(ground(q.xz)); };

      const t = float(1).toVar(), hit = float(0).toVar(), edge = float(0).toVar();
      // The two steps before this one: how far along they were, and how high above the sand.
      const t1 = float(1).toVar(), t2 = float(1).toVar(), d1 = float(1e3).toVar(), d2 = float(1e3).toVar();
      Loop(130, () => {
        const d = over(t).toVar();
        If(d.lessThan(0), () => { hit.assign(1); Break(); });
        // The ray came down on something and went up again. A crest is sharp enough to hide between two steps, so look for its tip.
        If(d1.lessThan(d2).and(d1.lessThan(d)).and(d1.lessThan(t.mul(0.008))), () => {
          const a = t2.toVar(), b = t.toVar(), G = 0.618;
          const u = b.sub(b.sub(a).mul(G)).toVar(), v = a.add(b.sub(a).mul(G)).toVar(), du = over(u).toVar(), dv = over(v).toVar();
          Loop(9, () => {
            If(du.lessThan(dv), () => { b.assign(v); v.assign(u); dv.assign(du); u.assign(b.sub(b.sub(a).mul(G))); du.assign(over(u)); })
              .Else(() => { a.assign(u); u.assign(v); du.assign(dv); v.assign(a.add(b.sub(a).mul(G))); dv.assign(over(v)); });
          });
          const low = min(du, dv);
          If(low.lessThan(0), () => { t1.assign(t2); t.assign(mix(v, u, du.lessThan(dv).select(1, 0))); hit.assign(1); Break(); });
          edge.assign(max(edge, low.lessThan(t.mul(cone).mul(3)).select(1, 0)));
        });
        t2.assign(t1); d2.assign(d1); t1.assign(t); d1.assign(d);
        t.addAssign(max(d.mul(0.46), t.mul(0.0025)));
        If(t.greaterThan(46), () => { Break(); });
      });
      // Come back to the surface itself, from the last place known to be above it.
      If(hit.greaterThan(0.5), () => {
        Loop(8, () => { const m = t1.add(t).mul(0.5).toVar(); If(over(m).lessThan(0), () => { t.assign(m); }).Else(() => { t1.assign(m); }); });
        t.assign(t1);
        // It only just went in: this is the outline of a dune.
        edge.assign(max(edge, over(t.mul(1.04)).greaterThan(t.mul(cone).mul(-1.5)).select(1, 0)));
      });
      // Sky
      const up = clamp(rd.y.add(0.03).mul(1.35), 0, 1).toVar();
      const sky = ramp(mix(float(0.86), float(0.1), pow(up, 0.6))).toVar();
      sky.assign(mix(sky, mix(c[2], c[3], 0.5), exp(up.mul(-6)).mul(0.35)));
      const sunDir = normalize(vec3(sin(k.light).mul(0.12).add(0.1), k.low.mul(0.42).add(0.05), 1));
      const sd = length(rd.xy.div(rd.z).sub(sunDir.xy.div(sunDir.z))).toVar();
      sky.addAssign(c[4].mul(smoothstep(0.052, 0.0495, sd)).mul(0.9));
      sky.addAssign(mix(c[3], c[4], 0.5).mul(exp(sd.mul(-7))).mul(0.4));
      sky.addAssign(vec3(1).mul(stars(p.add(seed.xy), 9, 0.05, 0.3)).mul(smoothstep(0.35, 0.02, dot(sky, vec3(0.33)))).mul(0.8));
      sky.addAssign(noise(vec3(p.x.mul(0.5).add(orbit.x.mul(0.3)), p.y.mul(3.5), seed.y.add(orbit.y.mul(0.3)))).mul(0.05).mul(smoothstep(0.5, 0, up)));

      const q = ro.add(rd.mul(t)).toVar();
      const e = max(t.mul(cone).mul(1.5), 0.002).toVar(), ez = e.mul(2).toVar();
      const h = ground(q.xz).toVar();
      const xa = ground(q.xz.add(vec2(e, 0))).toVar(), xb = ground(q.xz.sub(vec2(e, 0))).toVar();
      const za = ground(q.xz.add(vec2(0, ez))).toVar(), zb = ground(q.xz.sub(vec2(0, ez))).toVar();
      const nx = xa.sub(xb).div(e.mul(2)).toVar(), nz = za.sub(zb).div(ez.mul(2)).toVar();
      // The slope changes across this one pixel: a crest or a fold.
      const bend = max(abs(xa.add(xb).sub(h.mul(2)).div(e)), abs(za.add(zb).sub(h.mul(2)).div(ez)));
      edge.assign(max(edge, bend.greaterThan(0.12).select(hit, 0)));
      // Ripples run across the wind and fade before they can alias.
      const rp = q.x.mul(9).add(q.z.mul(21)).add(noise(vec3(q.xz.mul(1.4), 2)).mul(7)).add(th).toVar();
      const near = smoothstep(9, 2.4, t).mul(k.ripple);
      const rip = cos(rp).mul(near).mul(0.17).mul(smoothstep(0.9, 0.2, abs(nz)));
      const grainy = fbm(2)(vec3(q.xz.mul(70), 1)).mul(0.05).mul(smoothstep(8, 2, t));
      const n = normalize(vec3(nx.negate().sub(rip.mul(0.4)), 1, nz.negate().sub(rip).add(grainy))).toVar();

      // How narrowly the sun clears the sand, as a slope: the lowest value along the way decides the shadow.
      const clear = (a: N) => { const r = q.add(L.mul(a)); return r.y.sub(ground(r.xz)).div(a); };
      const sh = float(1).toVar(), ts = float(0.03).toVar(), was = float(0.03).toVar();
      const lo = float(0.03).toVar(), hi = float(0.03).toVar(), next = float(0).toVar();
      const top = k.height.mul(3).toVar();
      Loop(30, () => {
        const v = clear(ts).toVar();
        next.assign(ts.add(clamp(v.mul(ts).mul(0.45), ts.mul(0.06).add(0.02), 0.6)));
        If(v.lessThan(sh), () => { sh.assign(v); lo.assign(was); hi.assign(next); });
        If(sh.lessThan(0).or(q.y.add(L.y.mul(ts)).greaterThan(top)), () => { Break(); });
        was.assign(ts); ts.assign(next);
      });
      // The crest that decides it stood between two steps. Its exact place keeps the shadow's edge from breaking into teeth.
      If(sh.greaterThan(0).and(sh.lessThan(0.2)), () => {
        const G = 0.618, a = lo.toVar(), b = hi.toVar();
        const u = b.sub(b.sub(a).mul(G)).toVar(), v = a.add(b.sub(a).mul(G)).toVar(), du = clear(u).toVar(), dv = clear(v).toVar();
        Loop(8, () => {
          If(du.lessThan(dv), () => { b.assign(v); v.assign(u); dv.assign(du); u.assign(b.sub(b.sub(a).mul(G))); du.assign(clear(u)); })
            .Else(() => { a.assign(u); u.assign(v); du.assign(dv); v.assign(a.add(b.sub(a).mul(G))); dv.assign(clear(v)); });
        });
        sh.assign(min(sh, min(du, dv)));
      });
      sh.mulAssign(13);
      // Close behind a crest the edge of its shadow is thinner than a pixel.
      edge.assign(max(edge, sh.greaterThan(-0.5).and(sh.lessThan(1.5)).and(lo.lessThan(t.mul(cone).mul(40))).select(hit, 0)));
      sh.assign(smoothstep(0, 1, clamp(sh, 0, 1)));
      const diff = clamp(dot(n, L).mul(1.1), 0, 1).mul(sh).toVar();
      const bounce = clamp(n.y.mul(0.5).add(0.5), 0, 1);
      const tone = diff.mul(0.72).add(bounce.mul(0.1)).add(0.05);
      const sand = ramp(tone.mul(0.95).add(0.04)).mul(diff.mul(0.35).add(0.75)).toVar();
      sand.addAssign(c[1].mul(float(1).sub(diff)).mul(bounce).mul(0.14));
      sand.addAssign(c[4].mul(pow(max(dot(normalize(L.sub(rd)), n), 0), 22)).mul(sh).mul(0.12));
      const fog = float(1).sub(exp(t.mul(t).mul(k.haze).mul(-0.0034))).toVar();
      const air = mix(mix(c[2], c[3], 0.65), mix(c[3], c[4], 0.35), 0.4);
      sand.assign(mix(sand, air, clamp(fog, 0, 0.94)));
      return vec4(mix(sky, sand, hit), edge);
    });

    // One ray for most of the picture, five wherever an edge crosses the pixel.
    const sum = vec3(0).toVar(), n = float(0).toVar();
    Loop(5, ({ i }: N) => {
      const a = float(i).mul(Math.PI / 2).add(0.46);
      const o = vec2(cos(a), sin(a)).mul(float(i).greaterThan(0.5).select(0.4, 0));
      const got = look(p.add(o.mul(px))).toVar();
      sum.addAssign(got.xyz); n.addAssign(1);
      If(float(i).lessThan(0.5).and(got.w.lessThan(0.5)), () => { Break(); });
    });
    return sum.div(n).mul(float(1).sub(length(s).mul(0.02)));
  },
};
