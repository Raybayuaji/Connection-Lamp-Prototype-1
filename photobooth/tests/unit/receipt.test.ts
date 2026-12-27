import { describe, expect, it } from 'vitest';
import { code39 } from '../../src/barcode.ts';
import { POSES, PRODUCTS } from '../../src/content.ts';
import { columns, formatDate, makeReceipt, rupiah, sample, wrap } from '../../src/receipt.ts';
import { DEFAULTS, sanitize } from '../../src/settings.ts';

const COLS_58 = 30;

/** Small deterministic generator (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const make = (seed: number, retakes = 0) =>
  makeReceipt({
    eventName: 'Pesta',
    orderNumber: 42,
    retakes,
    now: new Date(2026, 11, 7, 21, 4),
    rng: seeded(seed),
  });

describe('makeReceipt', () => {
  it('adds up, for many random receipts', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = make(seed);
      const net = r.lines.reduce((n, l) => n + l.amount, 0) + r.discount.amount;
      expect(r.tax).toBe(Math.round(net * 0.11));
      expect(r.total).toBe(net + r.tax);
      expect(r.total).toBeGreaterThan(0);
      expect(new Set(r.lines.map((l) => l.id)).size).toBe(5);
    }
  });

  it('formats the header and varies between orders', () => {
    expect(make(1).orderNumber).toBe('0042');
    expect(make(1).date).toBe('07/12/2026 21:04');
    expect(make(1).lines).not.toEqual(make(2).lines);
  });

  it('bills for retakes', () => {
    expect(make(1, 2).lines.at(-1)).toMatchObject({ id: 'Foto ulang', qty: 2, amount: 10000 });
  });
});

describe('text layout', () => {
  it('formats rupiah', () => {
    expect([0, 500, 12500, -1234567].map(rupiah)).toEqual(['0', '500', '12.500', '-1.234.567']);
  });

  it('pads dates', () => {
    expect(formatDate(new Date(2026, 0, 2, 3, 4))).toBe('02/01/2026 03:04');
  });

  it('wraps words and splits monsters', () => {
    expect(wrap('satu dua tiga', 8)).toEqual(['satu dua', 'tiga']);
    expect(wrap('a abcdefghij', 4)).toEqual(['a', 'abcd', 'efgh', 'ij']);
  });

  it('keeps columns to the paper width', () => {
    expect(columns('kiri', 'kanan', 12)).toEqual(['kiri   kanan']);
    expect(columns('terlalu panjang', '9.000', 12)).toEqual(['terlalu', 'panjang', '       9.000']);
  });

  it('every joke fits 58 mm paper', () => {
    for (const p of PRODUCTS) {
      expect(columns(`3x ${p.id}`, rupiah(p.price), COLS_58), p.id).toHaveLength(1);
      expect(p.en.length, p.en).toBeLessThanOrEqual(COLS_58 - 3);
    }
    for (const p of POSES) {
      expect(p.id.length).toBeLessThanOrEqual(COLS_58 - 3);
      expect(p.en.length).toBeLessThanOrEqual(COLS_58 - 3);
    }
  });

  it('samples without repeats', () => {
    expect(sample([1, 2, 3], 3, seeded(1)).sort()).toEqual([1, 2, 3]);
    expect(sample([1, 2], 5, seeded(1))).toHaveLength(2);
  });
});

describe('barcode', () => {
  it('has 5 bars per character including start and stop', () => {
    expect(code39('0042').bars).toHaveLength(6 * 5);
    expect(code39('999999').width).toBeLessThanOrEqual(384);
    expect(() => code39('A')).toThrow(RangeError);
  });
});

describe('settings', () => {
  it('falls back to defaults on junk', () => {
    for (const junk of [null, 'x', 3, [], { dither: 'sparkle', paper: 70, contrast: NaN }]) {
      expect(sanitize(junk)).toEqual(DEFAULTS);
    }
  });

  it('keeps valid values and clamps the rest', () => {
    const s = sanitize({ eventName: '  Ultah Sari ', dither: 'bayer', paper: 80, contrast: 9 });
    expect(s).toMatchObject({ eventName: 'Ultah Sari', dither: 'bayer', paper: 80, contrast: 2 });
  });
});
