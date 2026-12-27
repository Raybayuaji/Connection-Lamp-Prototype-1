export interface MeshReport {
  triangles: number;
  vertices: number;
  degenerate: number;
  /** Directed edges without exactly one opposite partner. 0 means closed and consistently wound. */
  badEdges: number;
  /** Vertices where separate surfaces touch at a single point. */
  pinchedVertices: number;
  shells: number;
  volume: number;
  ok: boolean;
}

/** Checks triangle soup as a slicer sees it: corners join only where coordinates are identical. */
export function checkSoup(soup: Float32Array): MeshReport {
  const ids = new Map<string, number>();
  const n = soup.length / 9;
  const tri = new Uint32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const key = `${soup[i * 3] + 0},${soup[i * 3 + 1] + 0},${soup[i * 3 + 2] + 0}`;
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = ids.size));
    tri[i] = id;
  }
  const V = ids.size;
  let degenerate = 0;
  let volume = 0;
  const edges = new Map<number, number>(); // directed edge -> times used
  const next = new Map<number, number>(); // edge leaving v -> the other edge of that triangle at v
  const parent = Uint32Array.from({ length: V }, (_, i) => i);
  const find = (a: number) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  for (let t = 0; t < n; t++) {
    const v = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]];
    const c = soup.subarray(t * 9, t * 9 + 9);
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) degenerate++;
    volume += (c[0] * (c[4] * c[8] - c[5] * c[7]) + c[1] * (c[5] * c[6] - c[3] * c[8]) + c[2] * (c[3] * c[7] - c[4] * c[6])) / 6;
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], o = v[(e + 2) % 3];
      const key = a * V + b;
      edges.set(key, (edges.get(key) ?? 0) + 1);
      next.set(key, o);
      parent[find(a)] = find(b);
    }
  }
  let badEdges = 0;
  const degree = new Uint32Array(V);
  const start = new Int32Array(V).fill(-1);
  for (const [key, used] of edges) {
    const a = Math.floor(key / V), b = key % V;
    if (used !== 1 || edges.get(b * V + a) !== 1) badEdges++;
    degree[a]++;
    start[a] = b;
  }
  // Walk the fan of triangles round each vertex; one closed loop must visit them all.
  let pinchedVertices = 0;
  if (badEdges === 0)
    for (let v = 0; v < V; v++) {
      let b = start[v];
      let steps = 0;
      do {
        b = next.get(v * V + b)!;
        steps++;
      } while (b !== start[v] && steps <= degree[v]);
      if (steps !== degree[v]) pinchedVertices++;
    }
  const roots = new Set<number>();
  for (let v = 0; v < V; v++) roots.add(find(v));
  return {
    triangles: n, vertices: V, degenerate, badEdges, pinchedVertices, shells: roots.size, volume,
    ok: n > 0 && !degenerate && !badEdges && !pinchedVertices && roots.size === 1 && volume > 0,
  };
}
