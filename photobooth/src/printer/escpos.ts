import type { MonoBitmap } from '../bitmap.ts';
import type { PaperWidth } from './types.ts';

const ESC = 0x1b;
const GS = 0x1d;

export interface EscPosOptions {
  /**
   * Rows per raster command. Cheap printers have tiny buffers, so a strip is
   * sent as consecutive bands; the printer joins them without a gap.
   */
  bandRows?: number;
  /** 'partial' feeds to the cutter and cuts; 'none' feeds past the tear bar. */
  cut?: 'partial' | 'none';
}

/** 80 mm printers usually have a cutter, cheap 58 mm ones usually do not. */
export const DEFAULT_CUT: Record<PaperWidth, 'partial' | 'none'> = { 58: 'none', 80: 'partial' };

/** Pack rows [fromRow, toRow) at 8 dots per byte, leftmost dot in the high bit. */
export function packRows(bitmap: MonoBitmap, fromRow: number, toRow: number): Uint8Array {
  const { width, data } = bitmap;
  const stride = Math.ceil(width / 8);
  const out = new Uint8Array(stride * (toRow - fromRow));
  for (let y = fromRow; y < toRow; y++) {
    for (let x = 0; x < width; x++) {
      if (data[y * width + x]) out[(y - fromRow) * stride + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return out;
}

/**
 * Encode a bitmap as a complete ESC/POS job:
 *   ESC @            reset
 *   ESC a 0          align left
 *   GS v 0 ...       raster band, repeated
 *   ESC d 5          feed past the tear bar, or
 *   GS V 66 0        feed to the cutter and partial-cut
 */
export function encodeEscPos(bitmap: MonoBitmap, options: EscPosOptions = {}): Uint8Array {
  const { bandRows = 128, cut = 'none' } = options;
  const { width, height, data } = bitmap;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(`Bitmap must have a positive whole size, got ${width}x${height}`);
  }
  if (data.length !== width * height) {
    throw new RangeError(`Bitmap data is ${data.length} dots, expected ${width * height}`);
  }
  if (!Number.isInteger(bandRows) || bandRows < 1 || bandRows > 0xffff) {
    throw new RangeError(`bandRows must be 1..65535, got ${bandRows}`);
  }
  const stride = Math.ceil(width / 8);
  if (stride > 0xffff) throw new RangeError(`Bitmap is too wide: ${width} dots`);

  const parts: Uint8Array[] = [Uint8Array.of(ESC, 0x40, ESC, 0x61, 0)];
  for (let row = 0; row < height; row += bandRows) {
    const end = Math.min(row + bandRows, height);
    const rows = end - row;
    parts.push(
      Uint8Array.of(GS, 0x76, 0x30, 0, stride & 0xff, stride >> 8, rows & 0xff, rows >> 8),
      packRows(bitmap, row, end),
    );
  }
  parts.push(cut === 'partial' ? Uint8Array.of(GS, 0x56, 66, 0) : Uint8Array.of(ESC, 0x64, 5));

  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
