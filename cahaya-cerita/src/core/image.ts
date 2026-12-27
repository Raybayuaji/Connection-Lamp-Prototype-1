/** Greyscale picture, row 0 at the top, values 0 (black) to 1 (white). */
export interface GrayMap {
  w: number;
  h: number;
  data: Float32Array;
}

export interface Tone {
  brightness: number; // -1..1, 0 = unchanged
  contrast: number; // -1..1, 0 = unchanged
  gamma: number; // above 1 lifts the midtones
  invert: boolean;
}

export const NEUTRAL_TONE: Tone = { brightness: 0, contrast: 0, gamma: 1, invert: false };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function grayFromRGBA(rgba: ArrayLike<number>, w: number, h: number): GrayMap {
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) {
    const p = i * 4;
    const a = rgba[p + 3] / 255;
    const y = (0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]) / 255;
    data[i] = clamp01(y * a + (1 - a)); // transparent areas count as white
  }
  return { w, h, data };
}

export function toneValue(v: number, t: Tone): number {
  const slope = t.contrast >= 0 ? 1 + t.contrast * 3 : 1 + t.contrast;
  let x = clamp01((v - 0.5) * slope + 0.5 + t.brightness * 0.5);
  x = Math.pow(x, 1 / t.gamma);
  return t.invert ? 1 - x : x;
}

export function applyTone(src: GrayMap, t: Tone): GrayMap {
  return { w: src.w, h: src.h, data: src.data.map((v) => toneValue(v, t)) };
}

/** Weights for sampling n points spanning the full source length, edge to edge. */
function kernel(srcLen: number, n: number, periodic: boolean) {
  const count = periodic ? n : n - 1;
  const step = srcLen / Math.max(1, count);
  const half = Math.max(step, 1) / 2; // average when shrinking, interpolate when enlarging
  const out: { idx: number[]; wt: number[] }[] = [];
  for (let i = 0; i < n; i++) {
    const c = i * step;
    const lo = c - half;
    const hi = c + half;
    const idx: number[] = [];
    const wt: number[] = [];
    let sum = 0;
    for (let p = Math.floor(lo); p < hi; p++) {
      const cover = Math.min(hi, p + 1) - Math.max(lo, p);
      if (cover <= 1e-9) continue;
      const q = periodic ? ((p % srcLen) + srcLen) % srcLen : Math.min(srcLen - 1, Math.max(0, p));
      idx.push(q);
      wt.push(cover);
      sum += cover;
    }
    for (let k = 0; k < wt.length; k++) wt[k] /= sum;
    out.push({ idx, wt });
  }
  return out;
}

/** Area-averaged resample. Samples sit on the picture's edges, so mesh nodes line up with it. */
export function resample(src: GrayMap, w: number, h: number, wrapX = false): GrayMap {
  const kx = kernel(src.w, w, wrapX);
  const ky = kernel(src.h, h, false);
  const mid = new Float32Array(w * src.h);
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < w; x++) {
      const { idx, wt } = kx[x];
      let s = 0;
      for (let k = 0; k < idx.length; k++) s += src.data[y * src.w + idx[k]] * wt[k];
      mid[y * w + x] = s;
    }
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const { idx, wt } = ky[y];
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = 0; k < idx.length; k++) s += mid[idx[k] * w + x] * wt[k];
      data[y * w + x] = clamp01(s);
    }
  }
  return { w, h, data };
}

/** A drawn night scene with a full tonal range. Used as the opening picture and for the samples. */
export function makeTestImage(w: number, h: number): GrayMap {
  const data = new Float32Array(w * h);
  const smooth = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const s = h; // unit length
  const mx = w * 0.59, my = h * 0.3, mr = s * 0.13;
  const hx = w * 0.38, hy = h * 0.72; // house, bottom centre
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / w) * Math.PI * 2; // periodic, so it also wraps round a cylinder
      const v = y / h;
      const d = Math.hypot(x - mx, y - my);
      let c = 0.2 + 0.32 * v + 0.42 * Math.exp(-Math.pow(d / (s * 0.3), 1.4));
      const disc = 1 - smooth(mr - 1.5, mr + 1.5, d);
      const crater = 0.13 * Math.exp(-Math.pow(Math.hypot(x - mx + mr * 0.3, y - my - mr * 0.2) / (mr * 0.35), 2));
      c = c * (1 - disc) + (1 - crater) * disc;
      const ridges: [number, number][] = [
        [0.6 + 0.05 * Math.sin(u * 2 + 1) + 0.02 * Math.sin(u * 5), 0.42],
        [0.7 + 0.035 * Math.sin(u + 2.4) + 0.015 * Math.sin(u * 4 + 1), 0.25],
        [0.82 + 0.03 * Math.sin(u * 2 + 4), 0.1],
      ];
      for (const [r, tone] of ridges) {
        const m = smooth(r - 0.004, r + 0.004, v);
        c = c * (1 - m) + (tone + 0.12 * (1 - smooth(r, r + 0.12, v))) * m;
      }
      const ax = Math.abs(x - hx) / s, ay = (hy - y) / s; // house coordinates
      if (ax < 0.085 && ay > -0.12 && ay < 0.1) c = 0.05;
      if (ay >= 0.1 && ay < 0.19 && ax < 0.11 * (1 - (ay - 0.1) / 0.09)) c = 0.02;
      if (ax > 0.012 && ax < 0.055 && ay > 0.0 && ay < 0.06) c = 1;
      const glow = Math.hypot(x - hx, y - (hy - 0.03 * s)) / s;
      if (c < 0.9) c += 0.18 * Math.exp(-Math.pow(glow / 0.12, 2));
      data[y * w + x] = clamp01(c);
    }
  return { w, h, data };
}
