import type { ArtDef } from '../engine/types';
import { beam } from './beam';
import { blend } from './blend';
import { check } from './check';
import { chrome } from './chrome';
import { dots } from './dots';
import { enamel } from './enamel';
import { fade } from './fade';
import { lines } from './lines';
import { nacre } from './nacre';
import { ribbon } from './ribbon';
import { silk } from './silk';
import { veil } from './veil';
import { vortex } from './vortex';
import { waves } from './waves';

/**
 * Dial order. Everything is abstract, runs past every edge of the screen, and visibly moves. Ribbon opens because no two of its moments look alike, which is
 * what the dial is for. Neighbours are chosen to contrast: soft, then geometric, then material.
 */
export const ARTS: ArtDef[] = [
  ribbon,
  fade,
  enamel,
  veil,
  chrome,
  lines,
  blend,
  silk,
  waves,
  beam,
  nacre,
  check,
  vortex,
  dots,
];
