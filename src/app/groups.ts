import type { ArtDef } from '../engine/types';

/** Fine-tune in the order someone would describe the picture: what it is, its detail, then how it is lit. Names, then parameter ids. */
const GROUPS: Record<string, [string, string[]][]> = {
  chrome: [['Pour', ['swell', 'flow', 'scale']], ['Surface', ['polish', 'bands', 'tint']]],
  ribbon: [['Ribbon', ['count', 'width', 'twist', 'swing']], ['Satin', ['sheen', 'thread']]],
  reed: [['Glass', ['flutes', 'bend', 'angle', 'edge']], ['Sun', ['size', 'blur', 'split']]],
  fade: [['Bands', ['count', 'bend', 'slip', 'angle']], ['Gradient', ['reach', 'depth']]],
  enamel: [['Paint', ['layers', 'fold', 'scale']], ['Surface', ['calm', 'gloss']]],
  lumen: [['Sheets', ['fold', 'thin', 'angle']], ['Dark', ['dark', 'depth', 'glow']]],
  drag: [['Blade', ['pull', 'cover', 'angle']], ['Paint', ['streak', 'thick', 'size']]],
  exposure: [['Light', ['burn', 'spread', 'split']], ['Frame', ['edge', 'warp', 'angle']]],
  veil: [['Sheets', ['sheets', 'curve', 'clear', 'angle']], ['Edges', ['edge', 'lift']]],
  weave: [['Bands', ['count', 'gap', 'angle']], ['Satin', ['round', 'sheen', 'mix']]],
  blend: [['Colour fields', ['size', 'define', 'depth']], ['Flow', ['swirl', 'stretch', 'angle']]],
  lines: [['Lines', ['count', 'weight', 'swell', 'angle']], ['Shape', ['push', 'tint']]],
  echo: [['Rings', ['rings', 'slip', 'reach']], ['Paper', ['depth', 'turn']]],
  beam: [['Panes', ['count', 'width', 'fan', 'angle']], ['Glow', ['edge', 'glow']]],
  check: [['Grid', ['count', 'angle']], ['Cloth', ['push', 'spread', 'shade', 'tint']]],
  dots: [['Dots', ['count', 'size', 'round', 'angle']], ['Pattern', ['swell', 'spread']]],
  waves: [['Bands', ['bands', 'tones', 'angle']], ['Line', ['wave', 'bulge', 'lift']]],
  silk: [['Cloth', ['folds', 'depth', 'twist']], ['Weave', ['crease', 'sheen', 'weave']]],
  strata: [['Paper', ['sheets', 'terrain', 'fold', 'lift']], ['Detail', ['order', 'line']]],
  nacre: [['Film', ['size', 'film', 'swirl', 'drain']], ['Shine', ['gloss', 'vivid']]],
  pins: [['Columns', ['fine', 'tall', 'steps']], ['Relief', ['shape', 'swell', 'depth']]],
  vortex: [['Spiral', ['arms', 'pull', 'gap']], ['Depth', ['deep', 'eye', 'pleat']]],
  cubes: [['Cubes', ['count', 'scatter', 'drift']], ['Shading', ['depth', 'round', 'shade']]],
};

/** Every parameter appears exactly once; the lights and the grain close the list, then the movement. */
export function groupsOf(def: ArtDef): [string, string[]][] {
  const named = GROUPS[def.id] ?? [];
  const used = new Set(named.flatMap(([, ids]) => ids));
  const rest = def.params.map((p) => p.id).filter((id) => !used.has(id));
  return [...named, ['Light and finish', [...rest, 'grain']], ['Motion', ['motion']]];
}
