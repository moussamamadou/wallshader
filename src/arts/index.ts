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

/** Dial order. Neighbours are chosen to contrast: material, then landscape, then light. */
export const ARTS: ArtDef[] = [chrome, dunes, reed, bloom, eclipse, silk, magnetic, caustics, strata, nacre, frost, aurora];
