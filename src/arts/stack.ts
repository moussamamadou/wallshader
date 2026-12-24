import { Fn, abs, clamp, cos, exp, float, floor, max, min, mix, sin, smoothstep, vec3, type N } from '../engine/tsl';
import { hash11, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Slabs of coloured glass laid one on another, each folded a little further round than the one below, across the whole screen. */
export const stack: ArtDef = {
  id: 'stack',
  name: 'Stack',
  line: 'Folded glass, layer on layer',
  loop: 18,
  params: [
    { id: 'layers', label: 'Layers', min: 4, max: 22, value: 10, ends: ['Thick', 'Thin'] },
    { id: 'twist', label: 'Twist', min: 0, max: 1.6, value: 0.9, ends: ['Straight', 'Twisted'] },
    { id: 'folds', label: 'Folds', min: 0.4, max: 2.4, value: 0.95, ends: ['Broad', 'Narrow'] },
    { id: 'clear', label: 'Clearness', min: 0, max: 1, value: 0.5, ends: ['Solid', 'Clear'] },
    { id: 'lip', label: 'Edge light', min: 0, max: 1.4, value: 0.8 },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: -0.22 },
  ],
  grab: ['angle', 'twist'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Ember', seed: 6, palette: ['#0a0104', '#8a0a1e', '#ff2f14', '#ff8f3a', '#ffe0f0'] },
    {
      name: 'Ultraviolet',
      seed: 18,
      palette: ['#04021a', '#2a14e0', '#a01fff', '#ff5fb0', '#fff0ea'],
      params: { angle: 0.3 },
    },
    {
      name: 'Glacier',
      seed: 24,
      palette: ['#010818', '#003cc0', '#0098ff', '#5fffe0', '#ffffff'],
      params: { layers: 7 },
    },
    {
      name: 'Lime',
      seed: 39,
      palette: ['#010a08', '#006a4c', '#12cc6a', '#ccff2b', '#fbffd8'],
      params: { folds: 1.4 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const u = rot2(p, k.angle.negate()).toVar();
    // One slab: a zigzag wall of glass seen from the front. `n` says which one; its corners sit where the twist has carried them.
    const slab = Fn(([n, f]: N[]) => {
      const y = n.div(k.layers).toVar(),
        h = hash11(n.add(seed.x).add(90)).toVar();
      const turn = sin(y.mul(1.7).add(seed.y).add(sin(th).mul(motion).mul(0.8)))
        .mul(0.62)
        .add(sin(y.mul(0.8).add(seed.z).sub(cos(th).mul(motion).mul(0.9))).mul(0.5))
        .mul(k.twist);
      const x = u.x.mul(k.folds).add(turn).add(h.sub(0.5).mul(0.05)).add(40).toVar();
      const g = x.sub(floor(x)).toVar(),
        cut = sin(
          y
            .mul(1.3)
            .add(seed.x)
            .add(sin(th.add(1)).mul(motion).mul(0.8)),
        )
          .mul(0.2)
          .add(0.5)
          .toVar();
      const aa = px.mul(k.folds).toVar();
      const right = smoothstep(aa.mul(-0.7), aa.mul(0.7), g.sub(cut)).toVar();
      // Where one fold ends and the next begins the faces change over as well, across the same pixel.
      const wrap = float(0.5)
        .sub(g.min(g.oneMinus()).div(aa.mul(1.4)))
        .max(0);
      right.assign(mix(right, right.oneMinus(), wrap));
      const l = g.div(cut),
        r = g.sub(cut).div(cut.oneMinus());
      const facing = mix(cut, cut.oneMinus(), right).toVar(),
        along = min(l, r.oneMinus()).toVar();
      // The two faces look at different parts of the same moving studio.
      const lamp = sin(
        y
          .mul(1.15)
          .add(right.mul(2.3))
          .add(seed.z)
          .add(facing.mul(2.4))
          .add(sin(th).mul(motion).mul(1.1))
          .add(u.x.mul(0.7)),
      )
        .mul(0.5)
        .add(0.5)
        .toVar();
      const v = lamp.mul(0.56).add(along.mul(0.26)).add(h.sub(0.5).mul(0.16)).sub(right.mul(0.1)).toVar();
      const col = ramp(clamp(v, 0, 1))
        .mul(mix(float(0.32), float(1), smoothstep(0, 0.8, along.mul(0.5).add(lamp.mul(0.6)))))
        .toVar();
      // Seen through the slab: the far wall, dimmer and out of step.
      const far = sin(x.mul(6.283).add(f.mul(1.4)).add(y.mul(2)))
        .mul(0.5)
        .add(0.5);
      col.addAssign(
        ramp(clamp(lamp.oneMinus().mul(0.26).add(0.14), 0, 1))
          .mul(smoothstep(0.62, 0.95, far))
          .mul(0.6)
          .mul(k.clear),
      );
      const streak = exp(abs(along.sub(lamp.mul(0.7).add(0.15))).mul(-13)).mul(smoothstep(0.35, 0.9, lamp));
      col.addAssign(c[4].mul(streak).mul(0.28));
      const corner = exp(abs(g.sub(cut)).div(max(aa, 0.009)).negate()).add(
        exp(g.min(g.oneMinus()).div(max(aa, 0.006)).negate()).mul(0.3),
      );
      col.addAssign(mix(c[3], c[4], 0.6).mul(corner).mul(lamp.mul(0.6).add(0.1)).mul(k.lip));
      return col;
    });
    const v = u.y.mul(k.layers).mul(0.5).add(60).toVar(),
      n = floor(v).toVar(),
      f = v.sub(n).toVar();
    const w = px.mul(k.layers).mul(0.5).toVar();
    const col = slab(n, f).toVar(),
      above = slab(n.add(1), float(0)).toVar();
    // Thickness: shade under the slab above, then a rounded lip along the lower edge that catches what the next slab gives off.
    col.mulAssign(mix(float(1), float(0.3), exp(f.oneMinus().div(0.2).negate())));
    const lip = smoothstep(0.17, 0.12, f).toVar();
    const shelf = slab(n.sub(1), float(1)).mul(0.55).add(col.mul(0.75)).toVar();
    col.assign(mix(col, shelf, lip.mul(clamp(k.lip, 0, 1))));
    col.addAssign(
      shelf
        .mul(exp(abs(f.sub(0.145)).div(max(w, 0.02)).negate()))
        .mul(0.9)
        .mul(k.lip),
    );
    col.mulAssign(float(1).sub(exp(f.div(max(w, 0.02)).negate()).mul(0.8)));
    col.assign(mix(col, above.mul(0.3), smoothstep(w, 0, f.oneMinus()).mul(0.5)));
    return col.mul(
      noise(vec3(u.mul(0.9), seed.x))
        .mul(0.08)
        .add(1.06),
    );
  },
};
