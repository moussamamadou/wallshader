import type { Doc } from './store';
import { copyDoc, defOf } from './store';

/** One visible change to one property. `down` is offered instead once the property has no room left. */
export interface Move { param: string; by: number; up: string; down: string }

/** Three per piece, in the words someone would use while pointing at the picture. */
export const MOVES: Record<string, [Move, Move, Move]> = {
  chrome: [{ param: 'swell', by: 0.35, up: 'Fuller', down: 'Flatter' }, { param: 'flow', by: 0.4, up: 'More folds', down: 'Calmer' }, { param: 'scale', by: 0.5, up: 'Finer pour', down: 'Broader pour' }],
  ribbon: [{ param: 'width', by: 0.35, up: 'Wider', down: 'Narrower' }, { param: 'twist', by: 0.45, up: 'More twist', down: 'Less twist' }, { param: 'count', by: 1, up: 'Add a ribbon', down: 'Remove a ribbon' }],
  reed: [{ param: 'flutes', by: 8, up: 'More flutes', down: 'Fewer flutes' }, { param: 'size', by: 0.28, up: 'Bigger sun', down: 'Smaller sun' }, { param: 'blur', by: 0.6, up: 'Softer', down: 'Sharper' }],
  fade: [{ param: 'count', by: 1.8, up: 'More bands', down: 'Fewer bands' }, { param: 'bend', by: 0.5, up: 'Curve them', down: 'Straighten them' }, { param: 'reach', by: 0.45, up: 'More light', down: 'Less light' }],
  enamel: [{ param: 'layers', by: 2.5, up: 'More layers', down: 'Fewer layers' }, { param: 'fold', by: 0.35, up: 'More folded', down: 'Smoother' }, { param: 'scale', by: 0.5, up: 'Finer pour', down: 'Broader pour' }],
  lumen: [{ param: 'fold', by: 0.45, up: 'More folds', down: 'Smoother' }, { param: 'thin', by: 0.7, up: 'Thicker light', down: 'Finer light' }, { param: 'dark', by: 0.5, up: 'More dark', down: 'Less dark' }],
  drag: [{ param: 'pull', by: 0.5, up: 'Pull further', down: 'Pull less' }, { param: 'cover', by: 0.3, up: 'Cover more', down: 'Show more below' }, { param: 'size', by: 0.5, up: 'Smaller colours', down: 'Bigger colours' }],
  exposure: [{ param: 'burn', by: 0.4, up: 'Expose more', down: 'Expose less' }, { param: 'spread', by: 0.35, up: 'Bigger lights', down: 'Smaller lights' }, { param: 'warp', by: 0.6, up: 'More distorted', down: 'Less distorted' }],
  veil: [{ param: 'sheets', by: 2, up: 'Add sheets', down: 'Remove sheets' }, { param: 'curve', by: 0.4, up: 'More sweeping', down: 'Straighter' }, { param: 'angle', by: 0.8, up: 'Turn it', down: 'Turn it back' }],
  weave: [{ param: 'count', by: 0.9, up: 'Narrower bands', down: 'Broader bands' }, { param: 'gap', by: 0.16, up: 'Open the weave', down: 'Tighten the weave' }, { param: 'mix', by: 0.4, up: 'Mix the colours', down: 'Even the colours' }],
  blend: [{ param: 'define', by: 0.8, up: 'More defined', down: 'Mistier' }, { param: 'size', by: 0.5, up: 'Larger fields', down: 'Smaller fields' }, { param: 'swirl', by: 0.6, up: 'More swirl', down: 'Less swirl' }],
  lines: [{ param: 'count', by: 3, up: 'More lines', down: 'Fewer lines' }, { param: 'push', by: 0.4, up: 'Push harder', down: 'Straighten' }, { param: 'weight', by: 0.2, up: 'Heavier', down: 'Finer' }],
  echo: [{ param: 'rings', by: 3, up: 'More rings', down: 'Fewer rings' }, { param: 'slip', by: 0.5, up: 'Further off centre', down: 'Closer to centre' }, { param: 'turn', by: 0.5, up: 'More colour', down: 'Calmer colour' }],
  beam: [{ param: 'count', by: 2, up: 'Add panes', down: 'Remove panes' }, { param: 'fan', by: 0.45, up: 'Cross them more', down: 'Line them up' }, { param: 'width', by: 0.45, up: 'Broader', down: 'Narrower' }],
  check: [{ param: 'push', by: 0.4, up: 'Swell it', down: 'Flatten it' }, { param: 'count', by: 1.3, up: 'Smaller squares', down: 'Bigger squares' }, { param: 'spread', by: 0.35, up: 'Tighter swellings', down: 'Broader swellings' }],
  dots: [{ param: 'count', by: 1.8, up: 'Smaller dots', down: 'Bigger dots' }, { param: 'swell', by: 0.45, up: 'More contrast', down: 'More even' }, { param: 'spread', by: 0.6, up: 'Tighter pattern', down: 'Broader pattern' }],
  waves: [{ param: 'bands', by: 5, up: 'More bands', down: 'Fewer bands' }, { param: 'wave', by: 0.8, up: 'Rougher', down: 'Calmer' }, { param: 'angle', by: 0.7, up: 'Tilt it', down: 'Tilt back' }],
  silk: [{ param: 'folds', by: 0.7, up: 'More folds', down: 'Fewer folds' }, { param: 'depth', by: 0.6, up: 'Deeper', down: 'Smoother' }, { param: 'twist', by: 0.55, up: 'More twist', down: 'Less twist' }],
  strata: [{ param: 'sheets', by: 6, up: 'More sheets', down: 'Fewer sheets' }, { param: 'terrain', by: 0.4, up: 'Tighter curves', down: 'Broader curves' }, { param: 'fold', by: 0.7, up: 'More folds', down: 'Smoother' }],
  nacre: [{ param: 'size', by: 0.35, up: 'Broader', down: 'Finer' }, { param: 'swirl', by: 0.6, up: 'More swirl', down: 'Less swirl' }, { param: 'film', by: 0.4, up: 'Thicker film', down: 'Thinner film' }],
  pins: [{ param: 'fine', by: 4, up: 'Finer', down: 'Chunkier' }, { param: 'tall', by: 0.18, up: 'Taller', down: 'Shorter' }, { param: 'swell', by: 0.45, up: 'Busier', down: 'Calmer' }],
  vortex: [{ param: 'arms', by: 2, up: 'More arms', down: 'Fewer arms' }, { param: 'pull', by: 0.9, up: 'Pull deeper', down: 'Open up' }, { param: 'gap', by: 0.35, up: 'Wider gaps', down: 'Close the gaps' }],
  cubes: [{ param: 'count', by: 2, up: 'Smaller cubes', down: 'Bigger cubes' }, { param: 'scatter', by: 0.6, up: 'Scatter', down: 'Settle' }, { param: 'drift', by: 0.6, up: 'Stronger light', down: 'Even light' }],
};

/**
 * How a phone first sees a piece made on a wide canvas: centre across, centre down, and height, all in canvas heights and widths.
 * Chosen by eye with the clock on: a quiet place behind the time, the subject between the clock and the notification.
 * Heights above 1 step back past the edges of the canvas, where the art simply continues.
 */
export const PORTRAIT: Record<string, [x: number, y: number, h: number]> = {
  ribbon: [0.58, 0.53, 1.5], reed: [0.61, 0.48, 1.6], chrome: [0.48, 0.5, 1.3],
  veil: [0.52, 0.5, 1.3], weave: [0.5, 0.5, 1.2], blend: [0.5, 0.5, 1.2], lines: [0.5, 0.5, 1.2],
  fade: [0.5, 0.5, 1.2], enamel: [0.5, 0.5, 1.2], lumen: [0.5, 0.5, 1.3], drag: [0.5, 0.5, 1.2], exposure: [0.52, 0.5, 1.4],
  echo: [0.6, 0.55, 1.4], beam: [0.5, 0.5, 1.3], check: [0.5, 0.5, 1.2], dots: [0.5, 0.5, 1.2],
  waves: [0.5, 0.5, 1.2], silk: [0.5, 0.5, 1.3], strata: [0.5, 0.5, 1.4], nacre: [0.5, 0.5, 1.4],
  pins: [0.5, 0.5, 1.3], vortex: [0.64, 0.42, 1.4], cubes: [0.5, 0.5, 1.1],
};

/** What a move would make of this document. Everything but the one property is left exactly as it is. */
export function tryMove(doc: Doc, i: number): { doc: Doc; label: string } {
  const m = MOVES[doc.art][i], p = defOf(doc.art).params.find((q) => q.id === m.param)!;
  const v = doc.params[p.id];
  const up = p.max - v >= (p.step ? m.by : m.by * 0.4);
  const out = copyDoc(doc);
  out.params[p.id] = Math.min(p.max, Math.max(p.min, v + (up ? m.by : -m.by)));
  return { doc: out, label: up ? m.up : m.down };
}
