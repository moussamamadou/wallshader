import type { ArtDef } from '../engine/types';

/** Fine-tune in the order someone would describe the picture: what it is, its detail, then how it is lit. Names, then parameter ids. */
const GROUPS: Record<string, [string, string[]][]> = {
  chrome: [['Pour', ['swell', 'flow', 'scale']], ['Surface', ['polish', 'bands', 'tint']]],
  dunes: [['Dunes', ['height', 'wind', 'crest', 'ripple']], ['Sky', ['low', 'haze']]],
  ribbon: [['Ribbon', ['count', 'width', 'twist', 'swing']], ['Satin', ['sheen', 'thread']]],
  reed: [['Glass', ['flutes', 'bend', 'angle', 'edge']], ['Sun', ['size', 'blur', 'split']]],
  bloom: [['Flower', ['petals', 'open', 'width']], ['Petal detail', ['point', 'cup', 'vein']]],
  rain: [['Drops', ['drops', 'runs', 'size']], ['City', ['lights', 'street', 'glow', 'mist']]],
  clouds: [['Clouds', ['size', 'heap', 'puff', 'banks']], ['Air', ['line', 'haze']]],
  magma: [['Crust', ['size', 'warp', 'rough']], ['Seams', ['open', 'heat', 'spread']]],
  tide: [['Beach', ['angle', 'shore', 'curve']], ['Sea', ['waves', 'foam', 'lace', 'clear']]],
  scales: [['Scales', ['count', 'lift', 'ribs']], ['Ripple', ['wave', 'reach']]],
  waves: [['Bands', ['bands', 'tones', 'angle']], ['Line', ['wave', 'bulge', 'lift']]],
  silk: [['Cloth', ['folds', 'depth', 'twist']], ['Weave', ['crease', 'sheen', 'weave']]],
  caustics: [['Water', ['scale', 'depth', 'fall']], ['Pool', ['tiles', 'sun', 'split']]],
  horizon: [['Hills', ['ridges', 'height', 'terrain', 'line']], ['Air', ['shade', 'mist']]],
  strata: [['Paper', ['sheets', 'terrain', 'fold', 'lift']], ['Detail', ['order', 'line']]],
  nacre: [['Film', ['size', 'film', 'swirl', 'drain']], ['Shine', ['gloss', 'vivid']]],
  pins: [['Columns', ['fine', 'tall', 'steps']], ['Relief', ['shape', 'swell', 'depth']]],
  vortex: [['Spiral', ['arms', 'pull', 'gap']], ['Depth', ['deep', 'eye', 'pleat']]],
  cubes: [['Cubes', ['count', 'scatter', 'drift']], ['Shading', ['depth', 'round', 'shade']]],
  aurora: [['Curtains', ['curtains', 'curl', 'tall', 'rays']], ['Night', ['glow', 'lake', 'tilt']]],
};

/** Every parameter appears exactly once; the lights and the grain close the list, then the movement. */
export function groupsOf(def: ArtDef): [string, string[]][] {
  const named = GROUPS[def.id] ?? [];
  const used = new Set(named.flatMap(([, ids]) => ids));
  const rest = def.params.map((p) => p.id).filter((id) => !used.has(id));
  return [...named, ['Light and finish', [...rest, 'grain']], ['Motion', ['motion']]];
}
