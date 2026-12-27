import type { MonoBitmap } from './bitmap.ts';

export const DITHER_MODES = ['floyd-steinberg', 'atkinson', 'bayer'] as const;
export type DitherMode = (typeof DITHER_MODES)[number];

/** 8-bit-range greyscale image (0 = black, 255 = white), stored as floats. */
export interface GrayImage {
  width: number;
  height: number;
  data: Float32Array;
}

/** [dx, dy, weight] for a left-to-right pass; dx flips on right-to-left rows. */
type Kernel = ReadonlyArray<readonly [number, number, number]>;

const FLOYD_STEINBERG: Kernel = [
  [1, 0, 7 / 16],
  [-1, 1, 3 / 16],
  [0, 1, 5 / 16],
  [1, 1, 1 / 16],
];

// Atkinson only passes on 6/8 of the error, which is why it blows out
// highlights and crushes shadows. On thermal paper that is a feature.
const ATKINSON: Kernel = [
  [1, 0, 1 / 8],
  [2, 0, 1 / 8],
  [-1, 1, 1 / 8],
  [0, 1, 1 / 8],
  [1, 1, 1 / 8],
  [0, 2, 1 / 8],
];

const BAYER_8 = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28,
  52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39,
  13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

function diffuse(img: GrayImage, kernel: Kernel): MonoBitmap {
  const { width, height } = img;
  const buf = Float32Array.from(img.data);
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    // Serpentine scan: avoids the diagonal "worms" of a one-way pass.
    const dir = y % 2 === 0 ? 1 : -1;
    for (let n = 0; n < width; n++) {
      const x = dir === 1 ? n : width - 1 - n;
      const i = y * width + x;
      const old = buf[i];
      const black = old < 128;
      if (black) out[i] = 1;
      const err = old - (black ? 0 : 255);
      if (err === 0) continue;
      for (const [dx, dy, weight] of kernel) {
        const nx = x + dx * dir;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny >= height) continue;
        buf[ny * width + nx] += err * weight;
      }
    }
  }
  return { width, height, data: out };
}

function bayer(img: GrayImage): MonoBitmap {
  const { width, height, data } = img;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const threshold = ((BAYER_8[(y & 7) * 8 + (x & 7)] + 0.5) / 64) * 255;
      if (data[y * width + x] < threshold) out[y * width + x] = 1;
    }
  }
  return { width, height, data: out };
}

export function dither(img: GrayImage, mode: DitherMode): MonoBitmap {
  switch (mode) {
    case 'floyd-steinberg':
      return diffuse(img, FLOYD_STEINBERG);
    case 'atkinson':
      return diffuse(img, ATKINSON);
    case 'bayer':
      return bayer(img);
  }
}
