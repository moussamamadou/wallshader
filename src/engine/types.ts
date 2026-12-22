import type { N } from './tsl';

export interface ParamDef {
  id: string;
  /** Name shown to people. Describes what they see, never the maths. */
  label: string;
  min: number;
  max: number;
  value: number;
  /** Range the randomiser may use. Defaults to the middle 80% of the full range. */
  safe?: [number, number];
  /** Whole steps only (counts, symmetry). */
  step?: number;
  /** Words for the two ends of the scale, e.g. ["Matte", "Mirror"]. */
  ends?: [string, string];
}

export interface Preset {
  name: string;
  palette: Palette;
  seed: number;
  params?: Record<string, number>;
  grain?: number;
}

/** Five colour stops, sRGB hex, ordered from shadow to highlight. */
export type Palette = [string, string, string, string, string];

/** Where the piece sits for a given format. Interpolated by aspect ratio. */
export interface Pose {
  x: number;
  y: number;
  zoom: number;
  turn?: number;
}

export interface Poses {
  phone: Pose;
  desktop: Pose;
  ultrawide?: Pose;
}

export interface ArtContext {
  /** Artwork coordinates after framing. Short side spans -1..1, y is up. */
  p: N;
  /** Screen coordinates before framing, same units as `p`. */
  s: N;
  /** Half extents of the format in the units of `s`. */
  ext: N;
  /** Size of one output pixel in units of `p`. */
  px: N;
  /** Loop angle, 0..TAU. Only ever use it through whole-number harmonics. */
  th: N;
  /** (cos, sin) of the loop angle scaled by the motion amount. */
  orbit: N;
  /** Motion amount, 0 = still. */
  motion: N;
  /** Per-seed offset for noise domains. */
  seed: N;
  /** Per-piece parameters by id. */
  k: Record<string, N>;
  /** The five palette stops in linear light. */
  c: N[];
  /** Palette ramp, 0..1, interpolated perceptually. */
  ramp: (t: N) => N;
  /** Output of the piece's geometry pre-pass, if it has one. */
  pre?: N;
  /** Normalised position across the full format, 0..1. */
  q: N;
}

export interface PrePass {
  /** Grid resolution of the mesh along the long side. */
  cells: number;
  /** Returns clip position and additive colour for a mesh covering the format. */
  build: (ctx: PreContext) => { position: N; color: N };
  instances: number;
}

export interface PreContext extends Omit<ArtContext, 'pre' | 'p' | 's' | 'q'> {
  /** Grid position -1..1. */
  grid: N;
  /** Artwork coordinates to clip space, honouring framing and export tiles. */
  project: (p: N) => N;
  /** Screen position (-1..1) to artwork coordinates. */
  unproject: (g: N) => N;
}

export interface ArtDef {
  id: string;
  name: string;
  /** One plain sentence about the material. */
  line: string;
  /** Loop length in seconds while living on screen. */
  loop: number;
  params: ParamDef[];
  /** What shift-drag / two-finger drag moves, horizontal then vertical. */
  grab: [string | null, string | null];
  poses: Poses;
  presets: Preset[];
  pre?: PrePass;
  build: (ctx: ArtContext) => N;
}

/** Everything needed to reproduce a picture exactly. */
export interface Look {
  art: string;
  seed: number;
  palette: Palette;
  params: Record<string, number>;
  motion: number;
  grain: number;
  /** User offset added to the pose of the current format. */
  x: number;
  y: number;
  zoom: number;
  turn: number;
  /** 0..1, calms the area behind the clock or menu bar. */
  quiet: number;
  /** Take only this part of a larger canvas, normalised, y down. The output has the shape of the cut. */
  cut?: { x: number; y: number; w: number; h: number };
}
