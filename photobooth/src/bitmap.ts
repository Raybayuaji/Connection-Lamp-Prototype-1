/** 1-bit image, one byte per dot. 1 = black (heated dot), 0 = blank paper. */
export interface MonoBitmap {
  width: number;
  height: number;
  data: Uint8Array;
}

export function createBitmap(width: number, height: number): MonoBitmap {
  return { width, height, data: new Uint8Array(width * height) };
}

/** Copy `src` onto `dst` with its top-left corner at (x, y), clipping at the edges. */
export function blit(dst: MonoBitmap, src: MonoBitmap, x: number, y: number): void {
  for (let sy = 0; sy < src.height; sy++) {
    const dy = y + sy;
    if (dy < 0 || dy >= dst.height) continue;
    for (let sx = 0; sx < src.width; sx++) {
      const dx = x + sx;
      if (dx < 0 || dx >= dst.width) continue;
      dst.data[dy * dst.width + dx] = src.data[sy * src.width + sx];
    }
  }
}

/** Fraction of black dots (0..1) in a range of rows. */
export function inkDensity(b: MonoBitmap, fromRow: number, toRow: number): number {
  const start = fromRow * b.width;
  const end = Math.min(toRow, b.height) * b.width;
  if (end <= start) return 0;
  let ink = 0;
  for (let i = start; i < end; i++) ink += b.data[i];
  return ink / (end - start);
}
