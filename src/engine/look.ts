import type { ArtDef, Look } from './types';

export const lookFrom = (def: ArtDef, preset = 0): Look => {
  const p = def.presets[preset];
  return {
    art: def.id,
    seed: p.seed,
    palette: [...p.palette],
    params: Object.fromEntries(def.params.map((d) => [d.id, p.params?.[d.id] ?? d.value])),
    motion: 1,
    grain: p.grain ?? 0.16,
    x: 0,
    y: 0,
    zoom: 1,
    turn: 0,
    quiet: 0,
  };
};
export const cloneLook = (l: Look): Look => ({ ...l, palette: [...l.palette], params: { ...l.params } });
