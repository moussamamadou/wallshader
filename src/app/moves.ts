import type { Doc } from './store';
import { copyDoc, defOf } from './store';

/** One visible change to one property. `down` is offered instead once the property has no room left. */
export interface Move { param: string; by: number; up: string; down: string }

/** Three per piece, in the words someone would use while pointing at the picture. */
export const MOVES: Record<string, [Move, Move, Move]> = {
  chrome: [{ param: 'swell', by: 0.35, up: 'Fuller', down: 'Flatter' }, { param: 'flow', by: 0.4, up: 'More folds', down: 'Calmer' }, { param: 'scale', by: 0.5, up: 'Finer pour', down: 'Broader pour' }],
  dunes: [{ param: 'height', by: 0.3, up: 'Taller', down: 'Lower' }, { param: 'wind', by: 0.45, up: 'More winding', down: 'Straighter' }, { param: 'low', by: 0.28, up: 'Raise the sun', down: 'Lower the sun' }],
  ribbon: [{ param: 'width', by: 0.35, up: 'Wider', down: 'Narrower' }, { param: 'twist', by: 0.45, up: 'More twist', down: 'Less twist' }, { param: 'count', by: 1, up: 'Add a ribbon', down: 'Remove a ribbon' }],
  reed: [{ param: 'flutes', by: 8, up: 'More flutes', down: 'Fewer flutes' }, { param: 'size', by: 0.28, up: 'Bigger sun', down: 'Smaller sun' }, { param: 'blur', by: 0.6, up: 'Softer', down: 'Sharper' }],
  bloom: [{ param: 'petals', by: 24, up: 'More petals', down: 'Fewer petals' }, { param: 'open', by: 0.3, up: 'Open it', down: 'Close it' }, { param: 'width', by: 0.35, up: 'Wider petals', down: 'Slimmer petals' }],
  eclipse: [{ param: 'disc', by: 0.18, up: 'Bigger moon', down: 'Smaller moon' }, { param: 'reach', by: 0.8, up: 'Wider glow', down: 'Tighter glow' }, { param: 'light', by: 1.7, up: 'Move the spark', down: 'Move it back' }],
  waves: [{ param: 'bands', by: 5, up: 'More bands', down: 'Fewer bands' }, { param: 'wave', by: 0.8, up: 'Rougher', down: 'Calmer' }, { param: 'angle', by: 0.7, up: 'Tilt it', down: 'Tilt back' }],
  silk: [{ param: 'folds', by: 0.7, up: 'More folds', down: 'Fewer folds' }, { param: 'depth', by: 0.6, up: 'Deeper', down: 'Smoother' }, { param: 'twist', by: 0.55, up: 'More twist', down: 'Less twist' }],
  gyroid: [{ param: 'cells', by: 1.4, up: 'Smaller holes', down: 'Larger holes' }, { param: 'walls', by: 0.32, up: 'Thicker', down: 'Thinner' }, { param: 'tilt', by: 0.5, up: 'Tilt it', down: 'Tilt back' }],
  magnetic: [{ param: 'count', by: 9, up: 'Finer', down: 'Coarser' }, { param: 'poles', by: 1, up: 'Add a pole', down: 'Remove a pole' }, { param: 'length', by: 0.45, up: 'Longer', down: 'Shorter' }],
  caustics: [{ param: 'scale', by: 0.5, up: 'Choppier', down: 'Calmer' }, { param: 'depth', by: 0.25, up: 'Deeper', down: 'Shallower' }, { param: 'tiles', by: 0.7, up: 'Add tiles', down: 'Remove tiles' }],
  horizon: [{ param: 'ridges', by: 3, up: 'More ridges', down: 'Fewer ridges' }, { param: 'height', by: 0.8, up: 'Taller', down: 'Lower' }, { param: 'line', by: 0.35, up: 'Raise the skyline', down: 'Lower the skyline' }],
  knot: [{ param: 'coils', by: 2, up: 'Add coils', down: 'Remove coils' }, { param: 'tube', by: 0.05, up: 'Thicker', down: 'Thinner' }, { param: 'tilt', by: 0.5, up: 'Tilt it', down: 'Tilt back' }],
  strata: [{ param: 'sheets', by: 6, up: 'More sheets', down: 'Fewer sheets' }, { param: 'terrain', by: 0.4, up: 'Tighter curves', down: 'Broader curves' }, { param: 'fold', by: 0.7, up: 'More folds', down: 'Smoother' }],
  nacre: [{ param: 'size', by: 0.3, up: 'Bigger bubble', down: 'Smaller bubble' }, { param: 'swirl', by: 0.6, up: 'More swirl', down: 'Less swirl' }, { param: 'film', by: 0.4, up: 'Thicker film', down: 'Thinner film' }],
  pins: [{ param: 'fine', by: 4, up: 'Finer', down: 'Chunkier' }, { param: 'tall', by: 0.18, up: 'Taller', down: 'Shorter' }, { param: 'swell', by: 0.45, up: 'Busier', down: 'Calmer' }],
  vortex: [{ param: 'arms', by: 2, up: 'More arms', down: 'Fewer arms' }, { param: 'pull', by: 0.9, up: 'Pull deeper', down: 'Open up' }, { param: 'gap', by: 0.35, up: 'Wider gaps', down: 'Close the gaps' }],
  frost: [{ param: 'length', by: 0.28, up: 'Longer', down: 'Shorter' }, { param: 'girth', by: 0.6, up: 'Thicker', down: 'Slimmer' }, { param: 'fan', by: 0.5, up: 'Burst wider', down: 'Gather in' }],
  cubes: [{ param: 'count', by: 2, up: 'Smaller cubes', down: 'Bigger cubes' }, { param: 'scatter', by: 0.6, up: 'Scatter', down: 'Settle' }, { param: 'drift', by: 0.6, up: 'Stronger light', down: 'Even light' }],
  aurora: [{ param: 'curtains', by: 1, up: 'More curtains', down: 'Fewer curtains' }, { param: 'tall', by: 0.7, up: 'Taller', down: 'Shorter' }, { param: 'curl', by: 1, up: 'More curl', down: 'Less curl' }],
};

/**
 * How a phone first sees a piece made on a wide canvas: centre across, centre down, and height, all in canvas heights and widths.
 * Chosen by eye with the clock on: a quiet place behind the time, the subject between the clock and the notification.
 * Heights above 1 step back past the edges of the canvas, where the art simply continues.
 */
export const PORTRAIT: Record<string, [x: number, y: number, h: number]> = {
  ribbon: [0.58, 0.53, 1.5], bloom: [0.66, 0.22, 1.8], dunes: [0.54, 0.51, 1.6], reed: [0.61, 0.48, 1.6], chrome: [0.48, 0.5, 1.3],
  eclipse: [0.5, 0.41, 1.6], waves: [0.5, 0.5, 1.2], silk: [0.5, 0.5, 1.3], gyroid: [0.64, 0.39, 2], magnetic: [0.5, 0.5, 1.4],
  caustics: [0.46, 0.5, 1.2], horizon: [0.5, 0.5, 1.4], knot: [0.63, 0.4, 2], strata: [0.5, 0.5, 1.4], nacre: [0.64, 0.4, 2.1],
  pins: [0.5, 0.5, 1.3], vortex: [0.64, 0.42, 1.4], frost: [0.55, 0.46, 1.6], cubes: [0.5, 0.5, 1.1], aurora: [0.32, 0.5, 1.5],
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
