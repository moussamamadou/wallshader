import {
  Fn, Loop, abs, clamp, cos, dot, exp, float, floor, fract, max, min, mix, mx_noise_float, normalize,
  pow, select, sin, smoothstep, sqrt, vec2, vec3, vec4, type N,
} from './tsl';

export const rot2 = (p: N, a: N): N => {
  const c = cos(a), s = sin(a);
  return vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)));
};

/** Sine-free hashes (after Dave Hoskins), stable across WGSL and GLSL. */
export const hash11 = Fn(([x]: N[]) => {
  const a = fract(x.mul(0.1031)).toVar();
  a.mulAssign(a.add(33.33));
  a.mulAssign(a.add(a));
  return fract(a);
});
export const hash21 = Fn(([p]: N[]) => {
  const a = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
  a.addAssign(dot(a, a.yzx.add(33.33)));
  return fract(a.x.add(a.y).mul(a.z));
});
export const hash22 = Fn(([p]: N[]) => {
  const a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  a.addAssign(dot(a, a.yzx.add(33.33)));
  return fract(a.xx.add(a.yz).mul(a.zy));
});
export const hash23 = Fn(([p]: N[]) => {
  const a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  a.addAssign(dot(a, a.yxz.add(33.33)));
  return fract(a.xxy.add(a.yzz).mul(a.zyx));
});

export const noise = (p: N): N => mx_noise_float(p);

/** Fractal noise with a rotation per octave so no grid direction survives. */
export const fbm = (octaves: number, gain = 0.5) =>
  Fn(([p0]: N[]) => {
    const p = vec3(p0).toVar();
    const a = float(1).toVar();
    const sum = float(0).toVar();
    Loop(octaves, () => {
      sum.addAssign(a.mul(mx_noise_float(p)));
      a.mulAssign(gain);
      p.assign(vec3(
        p.y.mul(1.6).add(p.z.mul(1.2)),
        p.x.mul(-1.6).add(p.y.mul(0.72)).sub(p.z.mul(0.96)),
        p.x.mul(-1.2).sub(p.y.mul(0.96)).add(p.z.mul(1.28)),
      ).add(17.3));
    });
    return sum;
  });

/** Polynomial smooth minimum. */
export const smin = (a: N, b: N, k: N): N => {
  const h = max(float(k).sub(abs(a.sub(b))), 0).div(k);
  return min(a, b).sub(h.mul(h).mul(h).mul(k).div(6));
};

export const sq = (x: N): N => x.mul(x);
export const remap = (x: N, a: N, b: N): N => clamp(x.sub(a).div(float(b).sub(a)), 0, 1);
export const luma = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
export const saturateBy = (c: N, s: N): N => max(mix(vec3(luma(c)), c, s), 0);
export const gauss = (x: N, w: N): N => exp(sq(x.div(w)).negate());

/** Linear RGB <-> OKLab, for colour ramps that stay vivid through the middle. */
export const oklabToLinear = Fn(([c]: N[]) => {
  const l = c.x.add(c.y.mul(0.3963377774)).add(c.z.mul(0.2158037573)).toVar();
  const m = c.x.sub(c.y.mul(0.1055613458)).sub(c.z.mul(0.0638541728)).toVar();
  const s = c.x.sub(c.y.mul(0.0894841775)).sub(c.z.mul(1.291485548)).toVar();
  const L = l.mul(l).mul(l), M = m.mul(m).mul(m), S = s.mul(s).mul(s);
  return max(vec3(
    L.mul(4.0767416621).sub(M.mul(3.3077115913)).add(S.mul(0.2309699292)),
    L.mul(-1.2684380046).add(M.mul(2.6097574011)).sub(S.mul(0.3413193965)),
    L.mul(-0.0041960863).sub(M.mul(0.7034186147)).add(S.mul(1.707614701)),
  ), 0);
});

export const linearToSrgb = Fn(([c0]: N[]) => {
  const c = clamp(c0, 0, 1);
  return select(c.lessThan(0.0031308), c.mul(12.92), pow(c, vec3(1 / 2.4)).mul(1.055).sub(0.055));
});

/** Highlight shoulder: untouched up to 0.75, then rolls off to 1 without hue snapping to white too early. */
export const shoulder = Fn(([c]: N[]) => {
  const peak = max(c.x, max(c.y, c.z)).toVar();
  const k = 0.72;
  const over = peak.sub(k).div(1 - k);
  const mapped = select(peak.greaterThan(k), float(k).add(float(1 - k).mul(over.div(over.add(1)))), peak);
  const scaled = c.mul(mapped.div(max(peak, 1e-4)));
  const wash = smoothstep(1.1, 6, peak).mul(0.85);
  return mix(scaled, vec3(mapped), wash);
});

export const dirFrom = (az: N, el: N): N => normalize(vec3(cos(az).mul(cos(el)), sin(az).mul(cos(el)), sin(el)));

/** Value for tiling-free sparse points such as stars: brightness at `p`, `cells` per unit. */
export const stars = Fn(([p, cells, size, density]: N[]) => {
  const g = p.mul(cells);
  const id = floor(g);
  const h = hash23(id.add(91.7)).toVar();
  const c = fract(g).sub(h.xy.mul(0.7).add(0.15));
  const d2 = dot(c, c);
  const r = size.mul(h.z.mul(0.8).add(0.35));
  const on = smoothstep(density, density.mul(0.2), hash21(id.add(7.1)));
  return exp(d2.div(r.mul(r)).negate()).mul(on).mul(h.z.mul(h.z).mul(1.4).add(0.15));
});

/** Value noise, roughly a quarter of the cost of `noise`. For use inside marching loops. */
export const softNoise = Fn(([p]: N[]) => {
  const i = floor(p).toVar();
  const f = p.sub(i).toVar();
  const u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
  const h4 = (z: N): N => {
    const xs = fract(vec2(i.x, i.x.add(1)).mul(0.1031)), ys = fract(vec2(i.y, i.y.add(1)).mul(0.103)), zz = fract(z.mul(0.0973));
    const a = vec4(xs.x, xs.y, xs.x, xs.y), b = vec4(ys.x, ys.x, ys.y, ys.y);
    const d = a.mul(b.add(33.33)).add(b.mul(zz.add(33.33))).add(zz.mul(a.add(33.33)));
    return fract(a.add(d).add(b.add(d)).mul(zz.add(d)));
  };
  const l = mix(h4(i.z), h4(i.z.add(1)), u.z).toVar();
  return mix(mix(l.x, l.y, u.x), mix(l.z, l.w, u.x), u.y).mul(2).sub(1);
});

/** An angle that keeps going round instead of swaying. Whole turns only, so the loop still closes. */
export const travel = (th: N, motion: N): N => th.mul(max(floor(motion.add(0.5)), select(motion.greaterThan(0.05), 1, 0)));

/** Four rotated-grid samples of a hard-edged picture, one pixel wide. */
export const fourTap = (f: (o: N) => N, px: N): N => {
  const at = (x: number, y: number) => f(vec2(x, y).mul(px));
  return at(-0.125, -0.375).add(at(0.375, -0.125)).add(at(0.125, 0.375)).add(at(-0.375, 0.125)).mul(0.25);
};

/**
 * The nearest and second nearest of a jittered grid of points, each circling its own spot so the loop closes.
 * Returns the way to the nearest point, then both distances.
 */
export const cells = Fn(([g, sway]: N[]) => {
  const id = floor(g).toVar(), f = g.sub(id).toVar();
  const near = vec4(0, 0, 9, 9).toVar();
  // Counted out by the graphics chip: written out nine times, a piece that asks often takes far too long to start.
  Loop(9, ({ i }: N) => {
    const o = vec2(float(i).mod(3), floor(float(i).div(3))).sub(1).toVar();
    const h = hash23(id.add(o)).toVar(), a = h.z.mul(6.2832).toVar();
    const turn = vec2(cos(a), sin(a)).toVar();
    const r = o.add(h.xy.mul(0.76).add(0.12)).add(vec2(sway.x.mul(turn.x).sub(sway.y.mul(turn.y)), sway.x.mul(turn.y).add(sway.y.mul(turn.x)))).sub(f).toVar();
    const d = dot(r, r).toVar();
    near.assign(select(d.lessThan(near.z), vec4(r, d, near.z), vec4(near.xyz, min(near.w, d))));
  });
  return vec4(near.xy, sqrt(near.zw));
}).setLayout({ name: 'cells', type: 'vec4', inputs: [{ name: 'g', type: 'vec2' }, { name: 'sway', type: 'vec2' }] });
