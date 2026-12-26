import type { ArtDef } from '../engine/types';
import { abacus } from './abacus';
import { beam } from './beam';
import { blend } from './blend';
import { braid } from './braid';
import { cord } from './cord';
import { rise } from './rise';
import { carve } from './carve';
import { frill } from './frill';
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
import { warp } from './warp';
import { flow } from './flow';
import { groovy } from './groovy';
import { mesh } from './mesh';
import { voronoi } from './voronoi';
import { pins } from './pins';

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
  rise,
  flip,
  groom,
  plume,
  tube,
  chrome,
  cord,
  braid,
  silk,
  abacus,
  fold,
  lines,
  blend,
  frill,
  pleat,
  lathe,
  stack,
  waves,
  carve,
  pane,
  beam,
  nacre,
  vortex,
  dots,
  warp,
  flow,
  groovy,
  mesh,
  voronoi,
  pins,
];
