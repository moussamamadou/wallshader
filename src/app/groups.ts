import type { ArtDef } from '../engine/types';

/** Fine-tune in the order someone would describe the picture: what it is, its detail, then how it is lit. Names, then parameter ids. */
const GROUPS: Record<string, [string, string[]][]> = {
  chrome: [
    ['Pour', ['swell', 'flow', 'scale']],
    ['Surface', ['polish', 'bands', 'tint']],
  ],
  ribbon: [
    ['Ribbon', ['count', 'width', 'twist', 'swing']],
    ['Satin', ['sheen', 'thread']],
  ],
  fade: [
    ['Bands', ['count', 'bend', 'slip', 'angle']],
    ['Gradient', ['reach', 'depth']],
  ],
  enamel: [
    ['Paint', ['layers', 'fold', 'scale']],
    ['Surface', ['calm', 'gloss']],
  ],
  veil: [
    ['Sheets', ['sheets', 'curve', 'clear', 'angle']],
    ['Edges', ['edge', 'lift']],
  ],
  blend: [
    ['Colour fields', ['size', 'define', 'depth']],
    ['Flow', ['swirl', 'stretch', 'angle']],
  ],
  lines: [
    ['Lines', ['count', 'weight', 'swell', 'angle']],
    ['Shape', ['push', 'tint']],
  ],
  beam: [
    ['Panes', ['count', 'width', 'fan', 'angle']],
    ['Glow', ['edge', 'glow']],
  ],
  dots: [
    ['Dots', ['count', 'size', 'round', 'angle']],
    ['Pattern', ['swell', 'spread']],
  ],
  waves: [
    ['Bands', ['bands', 'tones', 'angle']],
    ['Line', ['wave', 'bulge', 'lift']],
  ],
  silk: [
    ['Cloth', ['folds', 'depth', 'twist']],
    ['Weave', ['crease', 'sheen', 'weave']],
  ],
  nacre: [
    ['Film', ['size', 'film', 'swirl', 'drain']],
    ['Shine', ['gloss', 'vivid']],
  ],
  reed: [
    ['Glass', ['ribs', 'bend', 'angle']],
    ['Behind it', ['scale']],
  ],
  flip: [
    ['Tiles', ['count', 'round', 'gap', 'angle']],
    ['Turning', ['spread']],
  ],
  pleat: [
    ['Pleats', ['count', 'sway', 'angle']],
    ['Folds', ['open', 'depth']],
  ],
  pane: [
    ['Panes', ['count', 'tilt', 'bevel']],
    ['Glass', ['split']],
  ],
  tube: [
    ['Tubes', ['count', 'wind', 'scale']],
    ['Colour', ['drift']],
  ],
  plume: [
    ['Blades', ['blades', 'curl', 'cup']],
    ['Rings', ['rings', 'lag']],
  ],
  stack: [
    ['Slabs', ['layers', 'folds', 'twist', 'angle']],
    ['Glass', ['clear']],
  ],
  abacus: [
    ['Beads', ['rows', 'pack', 'angle']],
    ['Pattern', ['swell', 'scale']],
  ],
  vortex: [
    ['Spiral', ['arms', 'pull', 'gap']],
    ['Depth', ['deep', 'eye', 'pleat']],
  ],
  warp: [
    ['Stripes', ['count', 'weight', 'swell', 'angle']],
    ['Swells', ['push']],
  ],
  flow: [
    ['Strands', ['count', 'weight', 'angle']],
    ['Field', ['turb', 'whirl']],
  ],
  groovy: [
    ['Bands', ['tones', 'repeat', 'twist']],
    ['Shape', ['focus', 'waves', 'depth']],
  ],
  mesh: [
    ['Satin', ['folds', 'warp', 'sheen']],
    ['Slats', ['slats', 'shift']],
  ],
  voronoi: [
    ['Cells', ['count', 'warp', 'gap']],
    ['Fill', ['relief', 'rings', 'glow']],
  ],
  pins: [
    ['Columns', ['count', 'high', 'steps']],
    ['Waves', ['wave', 'rough']],
  ],
};

/** Every parameter appears exactly once; the lights and the grain close the list, then the movement. */
export function groupsOf(def: ArtDef): [string, string[]][] {
  const named = GROUPS[def.id] ?? [];
  const used = new Set(named.flatMap(([, ids]) => ids));
  const rest = def.params.map((p) => p.id).filter((id) => !used.has(id));
  return [...named, ['Light and finish', [...rest, 'grain']], ['Motion', ['motion']]];
}
