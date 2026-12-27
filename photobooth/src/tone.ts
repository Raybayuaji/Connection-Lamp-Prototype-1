import type { GrayImage } from './dither.ts';

/** RGBA bytes to luminance. */
export function toGray(rgba: Uint8ClampedArray, width: number, height: number): GrayImage {
  const data = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  }
  return { width, height, data };
}

export interface Levels {
  lo: number;
  hi: number;
  gamma: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Automatic exposure for dim party rooms: stretch the 1st..99th percentile to
 * full range, then pick a gamma that lands the average a bit above mid-grey.
 */
export function measureLevels(img: GrayImage): Levels {
  const hist = new Uint32Array(256);
  for (const v of img.data) hist[clamp(Math.round(v), 0, 255)]++;
  const cut = img.data.length * 0.01;
  let lo = 0;
  for (let sum = 0; lo < 255 && (sum += hist[lo]) <= cut; ) lo++;
  let hi = 255;
  for (let sum = 0; hi > 0 && (sum += hist[hi]) <= cut; ) hi--;

  // Never stretch by more than ~3x, or a dark room becomes pure sensor noise.
  const MIN_RANGE = 80;
  if (hi - lo < MIN_RANGE) {
    const mid = (hi + lo) / 2;
    lo = clamp(mid - MIN_RANGE / 2, 0, 255 - MIN_RANGE);
    hi = lo + MIN_RANGE;
  }

  let total = 0;
  for (let v = 0; v < 256; v++) total += hist[v] * clamp((v - lo) / (hi - lo), 0, 1);
  const mean = clamp(total / img.data.length, 0.05, 0.95);
  const gamma = clamp(Math.log(0.55) / Math.log(mean), 0.6, 1.5);
  return { lo, hi, gamma };
}

/** Ease between two level sets so the live preview does not flicker. */
export function blendLevels(a: Levels, b: Levels, t: number): Levels {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return { lo: mix(a.lo, b.lo), hi: mix(a.hi, b.hi), gamma: mix(a.gamma, b.gamma) };
}

/** Apply levels and contrast (1 = neutral), then a light sharpen so faces survive 1-bit. */
export function applyTone(
  img: GrayImage,
  levels: Levels,
  contrast: number,
  sharpen = 0.6,
): GrayImage {
  const { width, height } = img;
  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const n = clamp((v - levels.lo) / (levels.hi - levels.lo), 0, 1) ** levels.gamma;
    lut[v] = clamp((n - 0.5) * contrast + 0.5, 0, 1) * 255;
  }
  const toned = new Float32Array(img.data.length);
  for (let i = 0; i < toned.length; i++) toned[i] = lut[clamp(Math.round(img.data[i]), 0, 255)];
  if (sharpen === 0) return { width, height, data: toned };

  const out = new Float32Array(toned);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const blur = (toned[i - 1] + toned[i + 1] + toned[i - width] + toned[i + width]) / 4;
      out[i] = clamp(toned[i] + (toned[i] - blur) * sharpen, 0, 255);
    }
  }
  return { width, height, data: out };
}
