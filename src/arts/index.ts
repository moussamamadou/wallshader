import type { ArtDef } from '../engine/types';
import { aurora } from './aurora';
import { bloom } from './bloom';
import { caustics } from './caustics';
import { chrome } from './chrome';
import { dunes } from './dunes';
import { eclipse } from './eclipse';
import { frost } from './frost';
import { magnetic } from './magnetic';
import { nacre } from './nacre';
import { reed } from './reed';
import { silk } from './silk';
import { strata } from './strata';
import { ribbon } from './ribbon';
import { horizon } from './horizon';
import { gyroid } from './gyroid';
import { pins } from './pins';
import { cubes } from './cubes';
import { waves } from './waves';
import { knot } from './knot';
import { vortex } from './vortex';

/** Dial order. Ribbon opens because no two of its moments look alike, which is what the dial is for. Neighbours are chosen to contrast: material, then landscape, then light. */
export const ARTS: ArtDef[] = [
  ribbon, bloom, dunes, reed, chrome, eclipse, waves, silk, gyroid, magnetic,
  caustics, horizon, knot, strata, nacre, pins, vortex, frost, cubes, aurora,
];
