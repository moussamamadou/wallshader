import type { ArtDef } from '../engine/types';
import { beam } from './beam';
import { blend } from './blend';
import { check } from './check';
import { chrome } from './chrome';
import { cubes } from './cubes';
import { dots } from './dots';
import { drag } from './drag';
import { echo } from './echo';
import { enamel } from './enamel';
import { exposure } from './exposure';
import { fade } from './fade';
import { lines } from './lines';
import { lumen } from './lumen';
import { nacre } from './nacre';
import { pins } from './pins';
import { reed } from './reed';
import { ribbon } from './ribbon';
import { silk } from './silk';
import { strata } from './strata';
import { veil } from './veil';
import { vortex } from './vortex';
import { waves } from './waves';
import { weave } from './weave';

/**
 * Dial order. Everything is abstract and runs past every edge of the screen. Ribbon opens because no two of its moments look alike, which is
 * what the dial is for. Neighbours are chosen to contrast: soft, then geometric, then material.
 */
export const ARTS: ArtDef[] = [
  ribbon, fade, enamel, lumen, veil, drag, exposure, chrome, lines, blend, weave,
  silk, echo, waves, beam, cubes, nacre, check, strata, dots, vortex, reed, pins,
];
