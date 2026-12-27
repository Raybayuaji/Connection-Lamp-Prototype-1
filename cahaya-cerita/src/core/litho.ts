import { resample, type GrayMap } from './image.ts';
import type { Mesh } from './mesh.ts';
import { lithoProblems, radii, unrolledWidth, type LithoSettings } from './settings.ts';

export interface Grid { nx: number; nz: number; cols: number; rows: number }

/** nx by nz cells. A cylinder has as many columns as cells because it closes on itself. */
export function gridFor(s: LithoSettings, resolution = s.resolution): Grid {
  let nx = Math.max(4, Math.round(unrolledWidth(s) / resolution));
  const nz = Math.max(4, Math.round(s.height / resolution));
  if (s.shape === 'cylinder') nx = Math.max(24, Math.round(nx / 4) * 4); // nodes on both axes: exact diameter
  if (s.shape === 'curved') nx = Math.max(8, Math.round(nx / 2) * 2); // node on the crown: exact depth
  return { nx, nz, cols: s.shape === 'cylinder' ? nx : nx + 1, rows: nz + 1 };
}

export function triangleCount(s: LithoSettings): number {
  const { nx, nz } = gridFor(s);
  return 2 * nx * nz + 6 * nx + (s.shape === 'cylinder' ? 0 : 6 * nz - 2);
}

/** Thickness in mm at every node, column by column from the left, row 0 at the bottom. */
export function thicknessField(img: GrayMap, s: LithoSettings, g: Grid): Float32Array {
  const wrap = s.shape === 'cylinder';
  const W = unrolledWidth(s);
  const dx = W / g.nx;
  const dz = s.height / g.nz;
  const eps = 1e-6;
  const b = s.border;
  // Node range covered by the picture.
  const c0 = wrap ? 0 : Math.ceil(b / dx - eps);
  const c1 = wrap ? g.cols - 1 : g.nx - c0;
  const r0 = Math.ceil(b / dz - eps);
  const r1 = g.nz - r0;
  const pic = resample(img, Math.max(2, c1 - c0 + 1), Math.max(2, r1 - r0 + 1), wrap);
  const range = s.maxT - s.minT;
  // The top border grows out at 45 degrees where there is room, so it prints without support.
  const ramp = Math.max(1e-6, Math.min(range, b * 0.8));
  const t = new Float32Array(g.cols * g.rows);
  for (let i = 0; i < g.cols; i++)
    for (let j = 0; j < g.rows; j++) {
      let v: number;
      if (i < c0 || i > c1 || j < r0) v = s.maxT;
      else if (j > r1) v = s.minT + range * Math.min(1, (b - (g.nz - j) * dz) / ramp);
      else v = s.maxT - range * pic.data[(r1 - j) * pic.w + (i - c0)];
      t[i * g.rows + j] = v;
    }
  return t;
}

/**
 * Builds the solid standing upright. Relief faces -Y (outward on bent shapes), so the
 * picture reads the right way round from the front with the light behind it.
 */
export function buildLitho(img: GrayMap, s: LithoSettings, resolution = s.resolution): Mesh {
  const problems = lithoProblems(s);
  if (problems.length) throw new Error(problems.join(' '));
  const g = gridFor(s, resolution);
  const { nx, nz, cols, rows } = g;
  const wrap = s.shape === 'cylinder';
  const field = thicknessField(img, s, g);
  const { inner, arc } = radii(s);

  // Relief: every node. Smooth face: top and bottom rows, plus full end columns on open shapes.
  const relief = cols * rows;
  const extra = wrap ? 0 : 2 * (nz - 1);
  const count = relief + cols * 2 + extra;
  const positions = new Float32Array(count * 3);
  const thickness = new Float32Array(count);
  const innerFlag = new Float32Array(count);
  const put = (n: number, i: number, t: number, z: number) => {
    if (s.shape === 'flat') {
      positions[n * 3] = -s.width / 2 + (s.width * i) / nx;
      positions[n * 3 + 1] = -t;
    } else {
      const a = -arc / 2 + (arc * i) / nx;
      positions[n * 3] = (inner + t) * Math.sin(a);
      positions[n * 3 + 1] = -(inner + t) * Math.cos(a);
    }
    positions[n * 3 + 2] = z;
  };
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const n = i * rows + j;
      put(n, i, field[n], (s.height * j) / nz);
      thickness[n] = field[n];
    }
  const F = (i: number, j: number) => (wrap ? i % nx : i) * rows + j;
  const bottom = (i: number) => relief + (wrap ? i % nx : i) * 2;
  const top = (i: number) => bottom(i) + 1;
  for (let i = 0; i < cols; i++) {
    put(bottom(i), i, 0, 0);
    put(top(i), i, 0, s.height);
  }
  // Back node j of the left (side 0) or right (side 1) end.
  const end = (side: number, j: number) => {
    const i = side ? nx : 0;
    if (j === 0) return bottom(i);
    if (j === nz) return top(i);
    return relief + cols * 2 + side * (nz - 1) + j - 1;
  };
  if (!wrap)
    for (let side = 0; side < 2; side++)
      for (let j = 1; j < nz; j++) put(end(side, j), side ? nx : 0, 0, (s.height * j) / nz);
  for (let n = relief; n < count; n++) {
    innerFlag[n] = 1;
    thickness[n] = s.minT;
  }

  const idx = new Uint32Array(3 * (2 * nx * nz + 6 * nx + (wrap ? 0 : 6 * nz)));
  let k = 0;
  const tri = (a: number, b: number, c: number) => {
    idx[k++] = a; idx[k++] = b; idx[k++] = c;
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      tri(F(i, j), F(i + 1, j), F(i + 1, j + 1));
      tri(F(i, j), F(i + 1, j + 1), F(i, j + 1));
    }
    tri(bottom(i), bottom(i + 1), F(i + 1, 0));
    tri(bottom(i), F(i + 1, 0), F(i, 0));
    tri(F(i, nz), F(i + 1, nz), top(i + 1));
    tri(F(i, nz), top(i + 1), top(i));
    if (!wrap && i === 0) {
      for (let j = 0; j < nz; j++) tri(bottom(1), end(0, j), end(0, j + 1));
      tri(bottom(1), top(0), top(1));
    } else if (!wrap && i === nx - 1) {
      for (let j = 0; j < nz; j++) tri(bottom(i), end(1, j + 1), end(1, j));
      tri(bottom(i), top(i), top(i + 1));
    } else {
      tri(bottom(i + 1), bottom(i), top(i));
      tri(bottom(i + 1), top(i), top(i + 1));
    }
  }
  if (!wrap)
    for (let j = 0; j < nz; j++) {
      tri(end(0, j), F(0, j), F(0, j + 1));
      tri(end(0, j), F(0, j + 1), end(0, j + 1));
      tri(end(1, j), F(nx, j + 1), F(nx, j));
      tri(end(1, j), end(1, j + 1), F(nx, j + 1));
    }
  return { positions, indices: idx.slice(0, k), thickness, inner: innerFlag };
}
