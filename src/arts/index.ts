import type { ArtDef } from '../engine/types';
import { aurora } from './aurora';
import { bloom } from './bloom';
import { caustics } from './caustics';
import { chrome } from './chrome';
import { clouds } from './clouds';
import { dunes } from './dunes';
import { magma } from './magma';
import { nacre } from './nacre';
import { rain } from './rain';
import { reed } from './reed';
import { scales } from './scales';
import { silk } from './silk';
import { strata } from './strata';
import { tide } from './tide';
import { ribbon } from './ribbon';
import { horizon } from './horizon';
import { pins } from './pins';
import { cubes } from './cubes';
import { waves } from './waves';
import { vortex } from './vortex';

/** Dial order. Ribbon opens because no two of its moments look alike, which is what the dial is for. Neighbours are chosen to contrast: material, then landscape, then light. */
export const ARTS: ArtDef[] = [
  ribbon, bloom, dunes, rain, chrome, scales, clouds, silk, magma, waves,
  caustics, horizon, reed, strata, nacre, tide, vortex, pins, aurora, cubes,
];
