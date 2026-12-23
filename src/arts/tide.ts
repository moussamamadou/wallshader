import { Fn, clamp, cos, dot, exp, float, fract, max, mix, sin, smoothstep, vec2, vec3, type N, TAU } from '../engine/tsl';
import { cells, fbm, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** A beach from straight above. Waves come in line by line, break into lace, run up the sand and leave it dark. */
export const tide: ArtDef = {
  id: 'tide', name: 'Tide', line: 'A beach, seen from a kite', loop: 16,
  params: [
    { id: 'angle', label: 'Coast', min: -1.57, max: 1.57, value: 0.62, ends: ['Turn left', 'Turn right'] },
    { id: 'shore', label: 'Waterline', min: -0.9, max: 0.9, value: -0.42, ends: ['Low', 'High'] },
    { id: 'curve', label: 'Bays', min: 0, max: 1.4, value: 0.7, ends: ['Straight', 'Curved'] },
    { id: 'waves', label: 'Waves', min: 1, max: 6, value: 2.6, ends: ['Few', 'Many'] },
    { id: 'foam', label: 'Foam', min: 0, max: 1.4, value: 0.85 },
    { id: 'lace', label: 'Lace', min: 2, max: 9, value: 5.4, ends: ['Open', 'Fine'] },
    { id: 'clear', label: 'Clear water', min: 0.2, max: 1.6, value: 0.8, ends: ['Deep', 'Shallow'] },
  ],
  grab: ['angle', 'shore'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Lagoon', seed: 12, palette: ['#04476b', '#0a9bab', '#7fdccb', '#f1cf9d', '#fffdf6'] },
    { name: 'Black sand', seed: 20, palette: ['#0b2b33', '#1f5f66', '#5f9a96', '#33302f', '#f4f6f2'], params: { foam: 1.1 } },
    { name: 'Rose bar', seed: 29, palette: ['#1b2a6b', '#4d6fd0', '#a9c8f2', '#f7b9a8', '#fffaf5'], params: { angle: -0.5 } },
    { name: 'Atlantic', seed: 44, palette: ['#0a2239', '#1f4e6e', '#6f9fae', '#d9c3a0', '#ffffff'], params: { waves: 3.8, foam: 1.2, clear: 0.55 } },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, c }) => {
    const u = rot2(p, k.angle.negate()).toVar(); // x runs along the coast, y out to sea
    const bay = noise(vec3(u.x.mul(0.55).add(seed.x), seed.y, 1)).mul(0.62).add(noise(vec3(u.x.mul(1.5).add(seed.y), seed.z, 5)).mul(0.2)).mul(k.curve).toVar();
    const sea = u.y.add(bay).sub(k.shore).toVar();
    const wash = noise(vec3(u.x.mul(1.1).add(seed.z), 3, seed.x)).toVar(), frill = noise(vec3(u.x.mul(5).add(seed.x), 6, orbit.x.mul(0.3))).mul(0.03).add(noise(vec3(u.x.mul(13).add(seed.x), 9, orbit.y.mul(0.3))).mul(0.011)).toVar();
    // The last wave runs up and drains back, not everywhere at once.
    const run = sin(th.mul(2).add(wash.mul(2.4))).mul(0.13).mul(motion.min(1.5)).add(wash.mul(0.08)).toVar();
    const d = sea.add(run).add(frill).toVar();
    const top = wash.mul(0.08).add(0.15).add(sea).add(frill.mul(0.6)).toVar(); // as far as the water ever came

    // Sand
    const grain = noise(vec3(p.mul(150), 2)).mul(0.035).add(noise(vec3(p.mul(60), 4)).mul(0.02));
    const drift = fbm(3)(vec3(p.mul(1.4).add(seed.xy), 2)).mul(0.06);
    const ripple = sin(sea.mul(46).add(noise(vec3(p.mul(2.6), 8)).mul(7))).mul(0.014).mul(smoothstep(0, -0.7, sea));
    const sand = c[3].mul(float(1).add(grain).add(drift).add(ripple)).toVar();
    const wet = smoothstep(-0.09, 0.05, top.add(noise(vec3(p.mul(5), 11)).mul(0.03))).toVar();
    const sheen = smoothstep(-0.16, 0.0, d).toVar(); // still shining just above the water
    sand.assign(mix(sand, sand.mul(mix(vec3(0.8, 0.76, 0.74), c[2].mul(0.45).add(0.36), sheen.mul(0.6))), wet.mul(0.9)));

    // Water over sand: the sand shows until it is too deep
    const deep = max(d, 0).toVar();
    const floorTint = noise(vec3(p.mul(1.1).add(seed.yz), 3)).mul(0.16).add(noise(vec3(p.mul(3.4).add(seed.zx), 6)).mul(0.07));
    const depth = float(1).sub(exp(deep.div(k.clear).mul(-1.7))).add(floorTint.mul(smoothstep(0.1, 0.8, deep))).toVar();
    const water = mix(mix(sand.mul(c[2].mul(0.7).add(0.3)), c[2], smoothstep(0.02, 0.24, depth)), c[1], smoothstep(0.2, 0.62, depth)).toVar();
    water.assign(mix(water, c[0], smoothstep(0.55, 1.05, depth)));

    // Swell: every wave is a slope that is light in front and dark behind, and breaks as it nears the sand
    const lines = Fn(([v]: N[]) => fract(v))(deep.add(0.001).pow(0.82).mul(k.waves).add(travel(th, motion).div(TAU).mul(2)).add(noise(vec3(u.x.mul(0.8).add(seed.y), deep.mul(0.7), 4)).mul(0.42)).add(noise(vec3(u.x.mul(3.2), deep.mul(1.5), 7)).mul(0.07))).toVar();
    const shoal = smoothstep(2.6, 0.25, deep).toVar();
    const crest = smoothstep(0, 0.035, lines).mul(smoothstep(0.42, 0.03, lines)).toVar();
    water.mulAssign(float(1).add(crest.mul(0.2).mul(shoal)).sub(smoothstep(0.75, 1, lines).mul(0.22).mul(shoal)));
    const glint = noise(vec3(u.x.mul(9), u.y.mul(24), orbit.x)).mul(noise(vec3(u.x.mul(7), u.y.mul(19), orbit.y.add(4))));
    water.addAssign(c[4].mul(max(glint, 0)).mul(0.13).mul(smoothstep(0.1, 0.6, deep)));

    // Foam: solid at the break, torn into lace behind it
    const q = p.add(vec2(noise(vec3(p.mul(2.2), orbit.x.mul(0.3))), noise(vec3(p.mul(2.2).add(7), orbit.y.mul(0.3)))).mul(0.2)).add(vec2(noise(vec3(p.mul(7.5).add(seed.xy), 3)), noise(vec3(p.mul(7.5).add(seed.yz), 8))).mul(0.045)).toVar();
    const a = cells(q.mul(k.lace), orbit.mul(0.12)), b = cells(q.mul(k.lace).mul(2.3).add(5), orbit.mul(0.12));
    const net = max(float(1).sub(a.w.sub(a.z).mul(1.7)), float(1).sub(b.w.sub(b.z).mul(1.9)).mul(0.82)).toVar();
    const patchy = noise(vec3(p.mul(1.3).add(seed.xz), 2)).mul(0.5).add(0.62).toVar();
    const breaking = smoothstep(2.3, 0.2, deep).mul(patchy).toVar();
    const trail = exp(lines.mul(-3.1)).mul(smoothstep(0, 0.02, lines)).mul(breaking);
    const edge = exp(deep.mul(-15)).mul(0.95);
    const amount = max(trail, edge).add(breaking.mul(0.24)).mul(k.foam).mul(1.35).toVar();
    const foam = smoothstep(float(1.02).sub(amount), float(1.22).sub(amount.mul(0.8)), net.add(noise(vec3(p.mul(26), 5)).mul(0.07))).mul(clamp(amount.mul(2.4), 0, 1)).toVar();
    const shade = smoothstep(0.05, 0, deep);
    water.mulAssign(float(1).sub(foam.mul(0.1)));
    water.assign(mix(water, c[4].mul(float(0.93).add(noise(vec3(p.mul(40), 1)).mul(0.05))), foam.mul(0.95)));

    const line = smoothstep(px.mul(-1), px, d);
    // The water stands a little proud of the sand and shades it.
    sand.mulAssign(float(1).sub(smoothstep(-0.028, 0, d).mul(0.22)));
    const lip = shade.mul(smoothstep(0.018, 0.004, deep)).mul(k.foam.min(1)).mul(0.8);
    return mix(sand, mix(water, c[4], lip), line).mul(float(1).add(dot(p, vec2(cos(k.angle.add(2)), sin(k.angle.add(2)))).mul(0.02)));
  },
};
