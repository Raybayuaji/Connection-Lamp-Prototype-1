/** Indexed triangle mesh in mm, Z up, counter-clockwise seen from outside. */
export interface Mesh {
  positions: Float32Array;
  indices: Uint32Array;
  /** Material thickness behind each vertex, mm. Lithophanes only. */
  thickness?: Float32Array;
  /** 1 on the smooth face that looks at the light, 0 on the relief. Lithophanes only. */
  inner?: Float32Array;
}

export interface Bounds { min: [number, number, number]; max: [number, number, number]; size: [number, number, number] }

export function bounds(p: Float32Array): Bounds {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    const a = i % 3;
    if (p[i] < min[a]) min[a] = p[i];
    if (p[i] > max[a]) max[a] = p[i];
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}
