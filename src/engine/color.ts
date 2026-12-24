import type { Palette } from './types';

export type RGB = [number, number, number];

export const hexToRgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const rgbToHex = (c: RGB): string =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

export const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);
export const hexToLinear = (hex: string): RGB => hexToRgb(hex).map(toLinear) as RGB;

export const linearToOklab = ([r, g, b]: RGB): RGB => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7825217688 * m - 0.808675766 * s,
  ];
};
export const oklabToLinear = ([L, a, b]: RGB): RGB => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
};
export const hexToOklab = (hex: string): RGB => linearToOklab(hexToLinear(hex));
export const oklabToHex = (lab: RGB): string => rgbToHex(oklabToLinear(lab).map((v) => toSrgb(Math.max(0, v))) as RGB);

export const mixHex = (a: string, b: string, t: number): string => {
  const A = hexToOklab(a),
    B = hexToOklab(b);
  return oklabToHex([0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * t) as RGB);
};
export const mixPalette = (a: Palette, b: Palette, t: number): Palette =>
  a.map((c, i) => mixHex(c, b[i], t)) as Palette;

/** Rotate hue and scale chroma while keeping each stop's lightness, so contrast survives. */
export const shiftPalette = (p: Palette, hue: number, chroma = 1): Palette =>
  p.map((hex) => {
    const [L, a, b] = hexToOklab(hex);
    const h = Math.atan2(b, a) + hue;
    let c = Math.hypot(a, b) * chroma;
    for (let i = 0; i < 24; i++) {
      const lin = oklabToLinear([L, c * Math.cos(h), c * Math.sin(h)]);
      if (lin.every((v) => v > -0.002 && v < 1.002)) break;
      c *= 0.93;
    }
    return oklabToHex([L, c * Math.cos(h), c * Math.sin(h)]);
  }) as Palette;

export const luminance = (hex: string): number => {
  const [r, g, b] = hexToLinear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (l1: number, l2: number): number => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
