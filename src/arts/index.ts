import type { ArtDef } from '../engine/types';
import { abacus } from './abacus';
import { beam } from './beam';
import { blend } from './blend';
import { braid } from './braid';
import { chrome } from './chrome';
import { dots } from './dots';
import { enamel } from './enamel';
import { fade } from './fade';
import { flip } from './flip';
import { groom } from './groom';
import { lathe } from './lathe';
import { lines } from './lines';
import { fold } from './fold';
import { nacre } from './nacre';
import { pane } from './pane';
import { pleat } from './pleat';
import { plume } from './plume';
import { puff } from './puff';
import { reed } from './reed';
import { ribbon } from './ribbon';
import { silk } from './silk';
import { stack } from './stack';
import { tube } from './tube';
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
  reed,
  enamel,
  puff,
  veil,
  flip,
  groom,
  plume,
  tube,
  chrome,
  braid,
  silk,
  abacus,
  fold,
  lines,
  blend,
  pleat,
  lathe,
  stack,
  waves,
  pane,
  beam,
  nacre,
  vortex,
  dots,
];
