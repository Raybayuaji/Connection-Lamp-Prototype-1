import { describe, expect, it } from 'vitest';
import { DITHER_MODES, dither, type GrayImage } from '../../src/dither.ts';
import { drawMascot } from '../../src/mascot.ts';
import { applyTone, measureLevels, toGray } from '../../src/tone.ts';

const flat = (v: number, width = 64, height = 64): GrayImage => ({
  width,
  height,
  data: new Float32Array(width * height).fill(v),
});
const ink = (d: Uint8Array) => d.reduce((n, v) => n + v, 0) / d.length;

describe.each(DITHER_MODES)('%s', (mode) => {
  it('keeps black black and white white', () => {
    expect(ink(dither(flat(0), mode).data)).toBe(1);
    expect(ink(dither(flat(255), mode).data)).toBe(0);
  });

  it('renders mid-grey as roughly half ink', () => {
    expect(ink(dither(flat(127.5), mode).data)).toBeCloseTo(0.5, 1);
  });

  it('only outputs 0 and 1, and leaves the input alone', () => {
    const img = drawMascot(90, 60, 1);
    const before = Float32Array.from(img.data);
    expect(new Set(dither(img, mode).data)).toEqual(new Set([0, 1]));
    expect(img.data).toEqual(before);
  });
});

it('Floyd-Steinberg preserves tone, Atkinson boosts contrast', () => {
  expect(ink(dither(flat(217), 'floyd-steinberg').data)).toBeCloseTo(0.15, 1);
  expect(ink(dither(flat(245), 'atkinson').data)).toBeLessThan(
    ink(dither(flat(245), 'floyd-steinberg').data),
  );
});

it('the three algorithms give different patterns', () => {
  const img = drawMascot(90, 60, 1);
  const patterns = DITHER_MODES.map((m) => dither(img, m).data.join(''));
  expect(new Set(patterns).size).toBe(3);
});

describe('tone', () => {
  it('converts RGBA to luminance', () => {
    const rgba = Uint8ClampedArray.from([255, 255, 255, 255, 0, 255, 0, 255]);
    const { data } = toGray(rgba, 2, 1);
    expect(data[0]).toBeCloseTo(255);
    expect(data[1]).toBeCloseTo(149.7, 0);
  });

  it('rescues an underexposed photo', () => {
    const img = drawMascot(90, 60, 1);
    const dark = { ...img, data: img.data.map((v) => v * 0.35) };
    const toned = applyTone(dark, measureLevels(dark), 1).data;
    const mean = (a: Float32Array) => a.reduce((n, v) => n + v, 0) / a.length;
    expect(mean(dark.data)).toBeLessThan(70);
    expect(mean(toned)).toBeGreaterThan(110);
    expect(mean(toned)).toBeLessThan(170);
  });

  it('survives flat black and flat white frames', () => {
    for (const v of [0, 255]) {
      const img = flat(v);
      const out = applyTone(img, measureLevels(img), 1.5).data;
      expect(out.every((x) => x >= 0 && x <= 255)).toBe(true);
    }
  });

  it('more contrast pushes tones apart', () => {
    const img = { width: 2, height: 1, data: Float32Array.from([100, 155]) };
    const levels = { lo: 0, hi: 255, gamma: 1 };
    const spread = (c: number) => {
      const { data } = applyTone(img, levels, c, 0);
      return data[1] - data[0];
    };
    expect(spread(1.5)).toBeGreaterThan(spread(1));
  });
});
