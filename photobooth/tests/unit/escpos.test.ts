import { describe, expect, it } from 'vitest';
import { createBitmap, type MonoBitmap } from '../../src/bitmap.ts';
import { encodeEscPos, packRows } from '../../src/printer/escpos.ts';
import { MockPrinter } from '../../src/printer/mock.ts';

const INIT = [0x1b, 0x40, 0x1b, 0x61, 0x00];
const FEED = [0x1b, 0x64, 0x05];

function fromRows(...rows: string[]): MonoBitmap {
  return {
    width: rows[0].length,
    height: rows.length,
    data: Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? 1 : 0))),
  };
}

describe('packRows', () => {
  it('puts the leftmost dot in the high bit', () => {
    expect([...packRows(fromRows('#.......', '.......#', '#.#.#.#.'), 0, 3)]).toEqual([
      0x80, 0x01, 0xaa,
    ]);
  });

  it('pads a width that is not a multiple of 8 with blank dots on the right', () => {
    expect([...packRows(fromRows('##########'), 0, 1)]).toEqual([0xff, 0xc0]);
  });

  it('packs only the requested rows', () => {
    expect([...packRows(fromRows('########', '....####', '........'), 1, 2)]).toEqual([0x0f]);
  });
});

describe('encodeEscPos', () => {
  it('encodes a tiny bitmap to exactly these bytes', () => {
    const bytes = encodeEscPos(fromRows('########........', '#..............#'));
    expect([...bytes]).toEqual([
      ...INIT,
      ...[0x1d, 0x76, 0x30, 0x00], // GS v 0, normal scale
      ...[0x02, 0x00], // 2 bytes per row
      ...[0x02, 0x00], // 2 rows
      ...[0xff, 0x00, 0x80, 0x01],
      ...FEED,
    ]);
  });

  it('ends with feed-and-partial-cut when asked', () => {
    const bytes = encodeEscPos(fromRows('########'), { cut: 'partial' });
    expect([...bytes.slice(-4)]).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });

  it.each([
    [384, 48],
    [576, 72],
  ])('sends %i dots as %i bytes per row', (width, stride) => {
    const bytes = encodeEscPos(createBitmap(width, 1));
    expect([...bytes.slice(5, 13)]).toEqual([0x1d, 0x76, 0x30, 0, stride, 0, 1, 0]);
    expect(bytes.length).toBe(INIT.length + 8 + stride + FEED.length);
  });

  it('splits tall images into bands with a shorter last band', () => {
    const bitmap = createBitmap(8, 300);
    bitmap.data[128 * 8] = 1; // first dot of the second band
    const bytes = encodeEscPos(bitmap, { bandRows: 128 });
    const band = (offset: number) => [...bytes.slice(offset, offset + 8)];
    const second = INIT.length + 8 + 128;
    const third = second + 8 + 128;
    expect(band(INIT.length)).toEqual([0x1d, 0x76, 0x30, 0, 1, 0, 128, 0]);
    expect(band(second)).toEqual([0x1d, 0x76, 0x30, 0, 1, 0, 128, 0]);
    expect(bytes[second + 8]).toBe(0x80);
    expect(band(third)).toEqual([0x1d, 0x76, 0x30, 0, 1, 0, 44, 0]);
    expect(bytes.length).toBe(third + 8 + 44 + FEED.length);
  });

  it('writes row counts over 255 little-endian', () => {
    const bytes = encodeEscPos(createBitmap(8, 300), { bandRows: 1000 });
    expect([...bytes.slice(11, 13)]).toEqual([0x2c, 0x01]);
  });

  it('rejects malformed input', () => {
    expect(() => encodeEscPos({ width: 0, height: 1, data: new Uint8Array() })).toThrow(RangeError);
    expect(() => encodeEscPos({ width: 8, height: 2, data: new Uint8Array(8) })).toThrow(RangeError);
    expect(() => encodeEscPos(createBitmap(8, 1), { bandRows: 0 })).toThrow(RangeError);
  });
});

describe('MockPrinter', () => {
  const instant = async () => {};

  it('encodes the job and reports progress up to the last row', async () => {
    const printer = new MockPrinter(instant);
    const seen: number[] = [];
    await printer.print(
      { bitmap: createBitmap(384, 50), paper: 58 },
      { onProgress: (rows) => seen.push(rows) },
    );
    expect(seen).toEqual([24, 48, 50]);
    expect(printer.lastJobBytes).toBe(5 + 8 + 48 * 50 + 3);
  });

  it('refuses a bitmap that does not match the paper', async () => {
    const job = { bitmap: createBitmap(384, 10), paper: 80 as const };
    await expect(new MockPrinter(instant).print(job)).rejects.toThrow('576 dots');
  });

  it('stops when aborted', async () => {
    const ctl = new AbortController();
    const job = { bitmap: createBitmap(384, 500), paper: 58 as const };
    let steps = 0;
    const printing = new MockPrinter().print(job, {
      signal: ctl.signal,
      onProgress: () => ++steps === 1 && ctl.abort(),
    });
    await expect(printing).rejects.toMatchObject({ name: 'AbortError' });
    expect(steps).toBe(1);
  });
});
