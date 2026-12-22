import { Fn, abs, atan, clamp, cos, dot, exp, float, length, max, mix, normalize, pow, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { fbm, noise, stars } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Totality: a corona combed along dipole field lines, chromosphere rim, diamond ring and scattered sky. */
export const eclipse: ArtDef = {
  id: 'eclipse', name: 'Eclipse', line: 'Totality, held open', loop: 20,
  params: [
    { id: 'disc', label: 'Moon', min: 0.25, max: 0.95, value: 0.56, ends: ['Far', 'Near'] },
    { id: 'reach', label: 'Corona', min: 0.2, max: 1.6, value: 0.8, ends: ['Tight', 'Wide'] },
    { id: 'comb', label: 'Filaments', min: 0, max: 1, value: 0.6 },
    { id: 'pull', label: 'Field pull', min: 0, max: 1.4, value: 0.6 },
    { id: 'diamond', label: 'Diamond', min: 0, max: 1, value: 0.62 },
    { id: 'sky', label: 'Sky glow', min: 0, max: 1, value: 0.5 },
    { id: 'light', label: 'Diamond angle', min: -3.14, max: 3.14, value: 0.75 },
  ],
  grab: ['light', 'reach'],
  poses: { phone: { x: 0, y: -0.38, zoom: 1 }, desktop: { x: 0, y: 0.02, zoom: 0.92 }, ultrawide: { x: 0.9, y: 0, zoom: 0.92 } },
  presets: [
    { name: 'Totality', seed: 2, palette: ['#04030c', '#2a1a78', '#e0418a', '#ff9d5c', '#fff6e6'] },
    { name: 'Cobalt', seed: 9, palette: ['#010309', '#06246e', '#1f6cff', '#8fd0ff', '#ffffff'], params: { comb: 0.8, reach: 1 } },
    { name: 'Red giant', seed: 16, palette: ['#0c0102', '#5e0610', '#ee2a12', '#ff8f2a', '#fff0c4'], params: { disc: 0.78, sky: 0.8 } },
    { name: 'Verdigris', seed: 25, palette: ['#010a0a', '#03443f', '#12a37c', '#b7ec7c', '#fffde2'], params: { pull: 1 } },
  ],
  build: ({ p, s, ext, th, orbit, motion, seed, k, ramp, c }) => {
    const R = k.disc;
    const d = length(p).toVar();
    const x = max(d.sub(R).div(R), 0).toVar();
    const a0 = atan(p.y, p.x);
    // Streamers bend toward the solar equator as they leave the surface.
    const a = a0.sub(sin(a0.mul(2).add(0.6)).mul(k.pull).mul(x.div(x.add(1.4)))).toVar();
    const dir = vec2(cos(a), sin(a)).toVar();
    const lobes = noise(vec3(dir.mul(1.25).add(orbit.mul(0.1)), seed.x)).mul(0.9).add(noise(vec3(dir.mul(2.6).sub(orbit.yx.mul(0.12)), seed.y)).mul(0.5)).toVar();
    const comb = (f: number, z: number, drift: number) =>
      noise(vec3(dir.mul(f), x.mul(0.55).add(z).add(seed.z).add(sin(th.add(z)).mul(drift).mul(motion)))).toVar();
    const f1 = comb(9, 1.7, 0.22), f2 = comb(23, 5.2, 0.3), f3 = comb(58, 9.1, 0.4);
    const strands = f1.mul(0.7).add(f2.mul(0.5)).add(f3.mul(0.34)).mul(smoothstep(0, 0.5, x).mul(0.6).add(0.4)).toVar();
    const reach = k.reach.mul(float(1).add(lobes.mul(0.95))).max(0.12).toVar();
    const fall = exp(x.div(reach).mul(-2.1)).mul(0.62).add(float(0.16).div(x.div(reach).mul(3.2).add(1).pow(2.6))).toVar();
    const corona = fall.mul(max(float(1).add(strands.mul(k.comb).mul(1.9)), 0.05)).toVar();
    const inner = exp(x.mul(-15)).toVar();

    const sky = exp(length(p.mul(vec2(0.55, 0.75))).negate().mul(1.25)).mul(k.sky);
    const horizon = smoothstep(0.6, -1.15, s.y.div(ext.y)).mul(k.sky);
    const col = c[0].mul(float(0.55).add(sky)).add(c[1].mul(sky.mul(0.42).add(horizon.mul(horizon).mul(0.5)))).toVar();
    col.addAssign(vec3(0.9, 0.95, 1).mul(stars(p.add(seed.xy), 7, 0.045, 0.34).add(stars(p.add(seed.yz), 17, 0.06, 0.2).mul(0.5))).mul(smoothstep(0.5, 0.05, corona)).mul(0.85));
    col.addAssign(ramp(pow(clamp(corona.mul(1.05), 0, 1), 0.62)).mul(corona).mul(1.75));
    col.addAssign(mix(c[4], vec3(1), 0.4).mul(inner).mul(1.5));

    // Chromosphere: short pink flames hugging the limb.
    const flame = pow(max(noise(vec3(dir.mul(6), seed.y.add(orbit.x.mul(0.3)))).add(noise(vec3(dir.mul(17), seed.z.add(orbit.y.mul(0.4)))).mul(0.5)), 0), 1.6);
    const prom = exp(x.div(flame.mul(0.085).add(0.005)).negate()).mul(smoothstep(0, 0.25, flame));
    col.addAssign(mix(c[2], vec3(1, 0.25, 0.4), 0.25).mul(prom).mul(3.2));

    // The moon itself: earthshine just above black, so the disc has weight.
    const q = p.div(R);
    const z = pow(max(float(1).sub(dot(q, q)), 0), 0.5);
    const n = normalize(vec3(q, z.add(1e-3)));
    const mare = fbm(5)(n.mul(2.2).add(seed)).toVar();
    const shine = max(dot(n, normalize(vec3(cos(k.light), sin(k.light), 0.35))), 0);
    const moon = mix(c[0], c[1], 0.3).mul(mare.mul(0.35).add(0.75)).mul(shine.mul(0.5).add(0.09)).mul(0.55);
    const limb = pow(float(1).sub(z), 7).mul(0.4);
    const aa = 0.0022;
    col.assign(mix(moon.mul(0.8).add(c[2].mul(limb).mul(0.6)), col, smoothstep(R.sub(aa), R.add(aa), d)));

    // Diamond ring: last bead of sun, with a tight bloom and faint diffraction.
    const bead = vec2(cos(k.light), sin(k.light)).mul(R);
    const b = p.sub(bead).toVar();
    const bd = length(b).toVar();
    const pulse = sin(th).mul(0.08).mul(motion).add(1);
    const ray = Fn(() => {
      const ba = atan(b.y, b.x);
      return pow(abs(cos(ba.mul(3).add(k.light))), 60).add(pow(abs(cos(ba.mul(2).add(0.5))), 160).mul(0.6));
    })();
    const glow = exp(bd.mul(-30)).mul(5).add(float(0.008).div(bd.mul(bd).add(0.006)).mul(smoothstep(R.sub(0.16), R.add(0.02), d).mul(0.9).add(0.1))).add(exp(bd.mul(-3.2)).mul(0.2).mul(smoothstep(R.sub(0.02), R.add(0.02), d))).add(ray.mul(exp(bd.mul(-6))).mul(0.5));
    const bloom: N = mix(c[3], c[4], clamp(glow.mul(0.6), 0, 1)).mul(glow).mul(k.diamond).mul(pulse);
    return col.add(bloom);
  },
};
