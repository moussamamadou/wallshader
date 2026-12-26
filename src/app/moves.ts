import type { Doc } from './store';
import { copyDoc, defOf } from './store';

/** One visible change to one property. `down` is offered instead once the property has no room left. */
export interface Move {
  param: string;
  by: number;
  up: string;
  down: string;
}

/** Three per piece, in the words someone would use while pointing at the picture. */
export const MOVES: Record<string, [Move, Move, Move]> = {
  chrome: [
    { param: 'swell', by: 0.35, up: 'Fuller', down: 'Flatter' },
    { param: 'flow', by: 0.4, up: 'More folds', down: 'Calmer' },
    { param: 'scale', by: 0.5, up: 'Finer pour', down: 'Broader pour' },
  ],
  ribbon: [
    { param: 'width', by: 0.35, up: 'Wider', down: 'Narrower' },
    { param: 'twist', by: 0.45, up: 'More twist', down: 'Less twist' },
    { param: 'count', by: 1, up: 'Add a ribbon', down: 'Remove a ribbon' },
  ],
  fade: [
    { param: 'count', by: 1.8, up: 'More bands', down: 'Fewer bands' },
    { param: 'bend', by: 0.5, up: 'Curve them', down: 'Straighten them' },
    { param: 'reach', by: 0.45, up: 'More light', down: 'Less light' },
  ],
  enamel: [
    { param: 'layers', by: 2.5, up: 'More layers', down: 'Fewer layers' },
    { param: 'fold', by: 0.35, up: 'More folded', down: 'Smoother' },
    { param: 'scale', by: 0.5, up: 'Finer pour', down: 'Broader pour' },
  ],
  veil: [
    { param: 'sheets', by: 2, up: 'Add sheets', down: 'Remove sheets' },
    { param: 'curve', by: 0.4, up: 'More sweeping', down: 'Straighter' },
    { param: 'angle', by: 0.8, up: 'Turn it', down: 'Turn it back' },
  ],
  blend: [
    { param: 'define', by: 0.8, up: 'More defined', down: 'Mistier' },
    { param: 'size', by: 0.5, up: 'Larger fields', down: 'Smaller fields' },
    { param: 'swirl', by: 0.6, up: 'More swirl', down: 'Less swirl' },
  ],
  lines: [
    { param: 'count', by: 3, up: 'More lines', down: 'Fewer lines' },
    { param: 'push', by: 0.4, up: 'Push harder', down: 'Straighten' },
    { param: 'weight', by: 0.2, up: 'Heavier', down: 'Finer' },
  ],
  beam: [
    { param: 'count', by: 2, up: 'Add panes', down: 'Remove panes' },
    { param: 'fan', by: 0.45, up: 'Cross them more', down: 'Line them up' },
    { param: 'width', by: 0.45, up: 'Broader', down: 'Narrower' },
  ],
  dots: [
    { param: 'count', by: 1.8, up: 'Smaller dots', down: 'Bigger dots' },
    { param: 'swell', by: 0.45, up: 'More contrast', down: 'More even' },
    { param: 'spread', by: 0.6, up: 'Tighter pattern', down: 'Broader pattern' },
  ],
  waves: [
    { param: 'bands', by: 5, up: 'More bands', down: 'Fewer bands' },
    { param: 'wave', by: 0.8, up: 'Rougher', down: 'Calmer' },
    { param: 'angle', by: 0.7, up: 'Tilt it', down: 'Tilt back' },
  ],
  silk: [
    { param: 'folds', by: 0.7, up: 'More folds', down: 'Fewer folds' },
    { param: 'depth', by: 0.6, up: 'Deeper', down: 'Smoother' },
    { param: 'twist', by: 0.55, up: 'More twist', down: 'Less twist' },
  ],
  nacre: [
    { param: 'size', by: 0.35, up: 'Broader', down: 'Finer' },
    { param: 'swirl', by: 0.6, up: 'More swirl', down: 'Less swirl' },
    { param: 'film', by: 0.4, up: 'Thicker film', down: 'Thinner film' },
  ],
  plume: [
    { param: 'blades', by: 24, up: 'More blades', down: 'Fewer blades' },
    { param: 'curl', by: 0.6, up: 'Curl it', down: 'Curl it back' },
    { param: 'rings', by: 0.6, up: 'Shorter rings', down: 'Longer rings' },
  ],
  stack: [
    { param: 'layers', by: 4, up: 'Thinner layers', down: 'Thicker layers' },
    { param: 'twist', by: 0.5, up: 'More twist', down: 'Less twist' },
    { param: 'folds', by: 0.6, up: 'More folds', down: 'Fewer folds' },
  ],
  abacus: [
    { param: 'rows', by: 4, up: 'More rows', down: 'Fewer rows' },
    { param: 'pack', by: 0.9, up: 'Pack them', down: 'Space them out' },
    { param: 'scale', by: 0.4, up: 'Finer light', down: 'Broader light' },
  ],
  reed: [
    { param: 'ribs', by: 3, up: 'More ribs', down: 'Fewer ribs' },
    { param: 'bend', by: 0.45, up: 'Bend it more', down: 'Clearer glass' },
    { param: 'scale', by: 0.4, up: 'Finer shapes', down: 'Broader shapes' },
  ],
  flip: [
    { param: 'count', by: 1.5, up: 'Smaller tiles', down: 'Bigger tiles' },
    { param: 'spread', by: 0.5, up: 'More scattered', down: 'More together' },
    { param: 'round', by: 0.45, up: 'Rounder', down: 'Squarer' },
  ],
  pleat: [
    { param: 'count', by: 4, up: 'More pleats', down: 'Fewer pleats' },
    { param: 'sway', by: 0.45, up: 'More flowing', down: 'Straighter' },
    { param: 'angle', by: 0.8, up: 'Turn it', down: 'Turn it back' },
  ],
  pane: [
    { param: 'count', by: 0.6, up: 'Smaller panes', down: 'Bigger panes' },
    { param: 'split', by: 0.5, up: 'More prism', down: 'Purer colour' },
    { param: 'bevel', by: 0.08, up: 'Wider bevels', down: 'Thinner bevels' },
  ],
  tube: [
    { param: 'count', by: 1.8, up: 'Thinner tubes', down: 'Fatter tubes' },
    { param: 'wind', by: 0.4, up: 'More winding', down: 'Calmer' },
    { param: 'drift', by: 0.5, up: 'More colours', down: 'Fewer colours' },
  ],
  vortex: [
    { param: 'arms', by: 2, up: 'More arms', down: 'Fewer arms' },
    { param: 'pull', by: 0.9, up: 'Pull deeper', down: 'Open up' },
    { param: 'gap', by: 0.35, up: 'Wider gaps', down: 'Close the gaps' },
  ],
  puff: [
    { param: 'size', by: 0.4, up: 'Smaller cushions', down: 'Larger cushions' },
    { param: 'air', by: 0.25, up: 'More air', down: 'Less air' },
    { param: 'crease', by: 0.5, up: 'More creases', down: 'Smoother' },
  ],
  groom: [
    { param: 'comb', by: 0.35, up: 'Swirl it', down: 'Straighten it' },
    { param: 'length', by: 0.35, up: 'Longer strands', down: 'Shorter strands' },
    { param: 'clump', by: 0.5, up: 'More tufts', down: 'More even' },
  ],
  fold: [
    { param: 'ridges', by: 1.4, up: 'More ridges', down: 'Fewer ridges' },
    { param: 'wander', by: 0.45, up: 'More winding', down: 'Straighter' },
    { param: 'depth', by: 0.3, up: 'Deeper', down: 'Shallower' },
  ],
  lathe: [
    { param: 'size', by: 0.25, up: 'Larger discs', down: 'Smaller discs' },
    { param: 'fan', by: 2.5, up: 'More fans', down: 'Fewer fans' },
    { param: 'grooves', by: 0.35, up: 'More grooves', down: 'Smoother' },
  ],
  braid: [
    { param: 'count', by: 0.6, up: 'Narrower straps', down: 'Wider straps' },
    { param: 'gap', by: 0.06, up: 'Loosen it', down: 'Tighten it' },
    { param: 'round', by: 0.35, up: 'Rounder', down: 'Flatter' },
  ],
  cord: [
    { param: 'count', by: 0.6, up: 'Thinner ropes', down: 'Thicker ropes' },
    { param: 'lay', by: 0.35, up: 'Tighter twist', down: 'Looser twist' },
    { param: 'bend', by: 0.5, up: 'More winding', down: 'Straighter' },
  ],
  rise: [
    { param: 'count', by: 0.8, up: 'Narrower columns', down: 'Wider columns' },
    { param: 'high', by: 0.35, up: 'Taller', down: 'Lower' },
    { param: 'loose', by: 0.5, up: 'Scatter them', down: 'Even them out' },
  ],
  carve: [
    { param: 'steps', by: 1.6, up: 'More sheets', down: 'Fewer sheets' },
    { param: 'wind', by: 0.4, up: 'More winding', down: 'Calmer' },
    { param: 'edge', by: 0.45, up: 'Thicker edges', down: 'Thinner edges' },
  ],
  frill: [
    { param: 'rows', by: 0.5, up: 'More rows', down: 'Fewer rows' },
    { param: 'folds', by: 1.2, up: 'More folds', down: 'Fewer folds' },
    { param: 'flare', by: 0.3, up: 'Fuller', down: 'Flatter' },
  ],
  warp: [
    { param: 'count', by: 5, up: 'More stripes', down: 'Fewer stripes' },
    { param: 'push', by: 0.5, up: 'Push harder', down: 'Straighten' },
    { param: 'weight', by: 0.15, up: 'Heavier', down: 'Finer' },
  ],
  flow: [
    { param: 'count', by: 6, up: 'More strands', down: 'Fewer strands' },
    { param: 'whirl', by: 0.35, up: 'Whirl it', down: 'Open it out' },
    { param: 'turb', by: 0.5, up: 'Wilder', down: 'Calmer' },
  ],
  groovy: [
    { param: 'repeat', by: 1, up: 'More bands', down: 'Fewer bands' },
    { param: 'waves', by: 0.3, up: 'Wavier', down: 'Smoother' },
    { param: 'twist', by: 0.7, up: 'Twist it', down: 'Twist it back' },
  ],
  mesh: [
    { param: 'slats', by: 4, up: 'More slats', down: 'Fewer slats' },
    { param: 'folds', by: 5, up: 'More folds', down: 'Fewer folds' },
    { param: 'warp', by: 0.9, up: 'Wilder', down: 'Calmer' },
  ],
  voronoi: [
    { param: 'count', by: 0.6, up: 'Smaller cells', down: 'Bigger cells' },
    { param: 'rings', by: 0.5, up: 'Add rings', down: 'Remove rings' },
    { param: 'warp', by: 0.4, up: 'Wavier', down: 'Straighter' },
  ],
  pins: [
    { param: 'count', by: 3, up: 'Finer columns', down: 'Chunkier columns' },
    { param: 'high', by: 0.15, up: 'Taller', down: 'Lower' },
    { param: 'wave', by: 0.6, up: 'Shorter waves', down: 'Longer waves' },
  ],
};

/**
 * How a phone first sees a piece made on a wide canvas: centre across, centre down, and height, all in canvas heights and widths.
 * Chosen by eye with the clock on: a quiet place behind the time, the subject between the clock and the notification.
 * Heights above 1 step back past the edges of the canvas, where the art simply continues.
 */
export const PORTRAIT: Record<string, [x: number, y: number, h: number]> = {
  ribbon: [0.58, 0.53, 1.5],
  chrome: [0.48, 0.5, 1.3],
  veil: [0.52, 0.5, 1.3],
  blend: [0.5, 0.5, 1.2],
  lines: [0.5, 0.5, 1.2],
  fade: [0.5, 0.5, 1.2],
  enamel: [0.5, 0.5, 1.2],
  beam: [0.5, 0.5, 1.3],
  dots: [0.5, 0.5, 1.2],
  waves: [0.5, 0.5, 1.2],
  silk: [0.5, 0.5, 1.3],
  nacre: [0.5, 0.5, 1.4],
  vortex: [0.5, 0.5, 1.4],
  plume: [0.5, 0.5, 1.2],
  stack: [0.5, 0.5, 1.2],
  abacus: [0.5, 0.5, 1.2],
  reed: [0.5, 0.5, 1.2],
  flip: [0.5, 0.5, 1.2],
  pleat: [0.5, 0.5, 1.2],
  pane: [0.5, 0.5, 1.3],
  tube: [0.5, 0.5, 1.2],
  puff: [0.5, 0.5, 1.2],
  groom: [0.5, 0.5, 1.2],
  fold: [0.5, 0.5, 1.2],
  lathe: [0.5, 0.5, 1.2],
  braid: [0.5, 0.5, 1.2],
  cord: [0.5, 0.5, 1.2],
  rise: [0.5, 0.5, 1.2],
  carve: [0.5, 0.5, 1.2],
  frill: [0.5, 0.5, 1.2],
  warp: [0.5, 0.5, 1.2],
  flow: [0.5, 0.5, 1.2],
  groovy: [0.5, 0.5, 1.2],
  mesh: [0.5, 0.5, 1.2],
  voronoi: [0.5, 0.5, 1.2],
  pins: [0.5, 0.5, 1.2],
};

/** What a move would make of this document. Everything but the one property is left exactly as it is. */
export function tryMove(doc: Doc, i: number): { doc: Doc; label: string; up: boolean } {
  const m = MOVES[doc.art][i],
    p = defOf(doc.art).params.find((q) => q.id === m.param)!;
  const v = doc.params[p.id];
  const up = p.max - v >= (p.step ? m.by : m.by * 0.4);
  const out = copyDoc(doc);
  out.params[p.id] = Math.min(p.max, Math.max(p.min, v + (up ? m.by : -m.by)));
  return { doc: out, label: up ? m.up : m.down, up };
}
