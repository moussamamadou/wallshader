/**
 * TSL re-exported loosely typed.
 *
 * The node typings model every overload of every operator, which makes long
 * procedural expressions slow to check and noisy to read. Shader code here is
 * verified by rendering it, so nodes are `any` and everything around them is strict.
 */
import * as TSL from 'three/tsl';

export type N = any;
const T = TSL as unknown as Record<string, any>;

export const {
  Fn,
  If,
  Loop,
  Break,
  select,
  uniform,
  uniformArray,
  texture,
  log2,
  textureBicubicLevel,
  uv,
  varying,
  positionGeometry,
  float,
  int,
  vec2,
  vec3,
  vec4,
  mat2,
  mat3,
  sin,
  cos,
  tan,
  asin,
  acos,
  atan,
  abs,
  sign,
  floor,
  ceil,
  fract,
  mod,
  min,
  max,
  mix,
  clamp,
  saturate,
  smoothstep,
  step,
  pow,
  exp,
  log,
  sqrt,
  inverseSqrt,
  length,
  distance,
  dot,
  cross,
  normalize,
  reflect,
  refract,
  dFdx,
  dFdy,
  mx_noise_float,
  screenCoordinate,
  instanceIndex,
} = T;

export const PI = Math.PI;
export const TAU = Math.PI * 2;
