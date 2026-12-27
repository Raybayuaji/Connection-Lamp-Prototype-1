import type { Mesh } from './mesh.ts';

export const stlBytes = (triangles: number) => 84 + triangles * 50;

/** Binary STL. The format carries no unit; slicers read it as mm. */
export function encodeSTL(m: Mesh, name = 'Cahaya Cerita, units mm'): ArrayBuffer {
  const n = m.indices.length / 3;
  const buf = new ArrayBuffer(stlBytes(n));
  const v = new DataView(buf);
  for (let i = 0; i < Math.min(79, name.length); i++) v.setUint8(i, name.charCodeAt(i) & 127);
  v.setUint32(80, n, true);
  const p = m.positions;
  let o = 84;
  for (let t = 0; t < n; t++) {
    const a = m.indices[t * 3] * 3, b = m.indices[t * 3 + 1] * 3, c = m.indices[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    v.setFloat32(o, nx / l, true); v.setFloat32(o + 4, ny / l, true); v.setFloat32(o + 8, nz / l, true);
    o += 12;
    for (const q of [a, b, c])
      for (let k = 0; k < 3; k++, o += 4) v.setFloat32(o, p[q + k], true);
    o += 2;
  }
  return buf;
}

/** Reads a binary STL back as raw triangle corners, 9 floats each. */
export function decodeSTL(buf: ArrayBuffer): Float32Array {
  const v = new DataView(buf);
  const n = v.getUint32(80, true);
  if (buf.byteLength !== stlBytes(n)) throw new Error('STL length does not match its triangle count');
  const out = new Float32Array(n * 9);
  for (let t = 0; t < n; t++)
    for (let k = 0; k < 9; k++) out[t * 9 + k] = v.getFloat32(84 + t * 50 + 12 + k * 4, true);
  return out;
}
