import Module, { type ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkSoup } from '../src/core/check.ts';
import { makeTestImage, NEUTRAL_TONE, resample, toneValue, type GrayMap } from '../src/core/image.ts';
import { buildLitho, triangleCount } from '../src/core/litho.ts';
import { bounds, type Mesh } from '../src/core/mesh.ts';
import { checkFit } from '../src/core/printer.ts';
import { DEFAULT_BASE, DEFAULT_LITHO, DEFAULT_STRIP, lithoProblems, MATERIALS, radii, type LithoSettings, type Shape } from '../src/core/settings.ts';
import { baseLayout, baseProblems, buildBase, buildStrip, STRIP_STEP_W, stripThicknesses } from '../src/core/solids.ts';
import { decodeSTL, encodeSTL } from '../src/core/stl.ts';

let wasm: ManifoldToplevel;
beforeAll(async () => {
  wasm = await Module();
  wasm.setup();
});

const scene = makeTestImage(160, 120);
const flatGray = (v: number): GrayMap => ({ w: 2, h: 2, data: new Float32Array(4).fill(v) });
const noise: GrayMap = { w: 97, h: 61, data: Float32Array.from({ length: 97 * 61 }, (_, i) => (Math.sin(i * 127.1) * 43758.5453) % 1).map(Math.abs) };
const make = (o: Partial<LithoSettings>): LithoSettings => ({ ...DEFAULT_LITHO, width: 60, height: 50, resolution: 0.8, ...o });
const shapes: Shape[] = ['flat', 'curved', 'cylinder'];

/** Joins corners with identical coordinates, as a slicer does. */
function weld(soup: Float32Array) {
  const ids = new Map<string, number>();
  const points: number[] = [];
  const triVerts = new Uint32Array(soup.length / 3);
  for (let i = 0; i < triVerts.length; i++) {
    const p = soup.subarray(i * 3, i * 3 + 3);
    const key = p.join();
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = ids.size)); points.push(...p); }
    triVerts[i] = id;
  }
  return new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(points), triVerts });
}

/** Encode, read back, check the bytes a slicer would get, then ask a second library. */
function exported(m: Mesh) {
  const soup = decodeSTL(encodeSTL(m));
  const report = checkSoup(soup);
  expect(report).toMatchObject({ degenerate: 0, badEdges: 0, pinchedVertices: 0, shells: 1, ok: true });
  const solid = new wasm.Manifold(weld(soup));
  expect(solid.status()).toBe('NoError');
  expect(solid.volume()).toBeCloseTo(report.volume, 0);
  solid.delete();
  return { report, size: bounds(soup).size, min: bounds(soup).min, soup };
}

/** Solid length along a ray through the exported triangles: thickness as printed. */
function rayThickness(soup: Float32Array, o: number[], dir: number[]) {
  const hits: number[] = [];
  for (let i = 0; i < soup.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = soup.subarray(i, i + 9);
    const e1 = [bx - ax, by - ay, bz - az], e2 = [cx - ax, cy - ay, cz - az];
    const h = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
    const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(det) < 1e-12) continue;
    const s = [o[0] - ax, o[1] - ay, o[2] - az];
    const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) / det;
    const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (u >= 0 && v >= 0 && u + v <= 1 && t > 0) hits.push(t);
  }
  return Math.max(...hits) - Math.min(...hits);
}

describe('every shape is a closed, manifold solid of the right size', () => {
  for (const shape of shapes)
    for (const [label, img] of [['scene', scene], ['noise', noise]] as const)
      for (const border of [0, 1, 4])
        it(`${shape}, ${label}, border ${border}`, () => {
          const s = make({ shape, border });
          const { size, min, report } = exported(buildLitho(img, s));
          expect(report.triangles).toBe(triangleCount(s));
          expect(min[2]).toBe(0);
          expect(size[2]).toBeCloseTo(s.height, 3);
          const { outer, inner, arc } = radii(s);
          if (border > 0 || shape === 'flat') expect(size[0]).toBeCloseTo(s.width, 3);
          else {
            expect(size[0]).toBeLessThanOrEqual(s.width + 1e-3);
            expect(size[0]).toBeGreaterThanOrEqual(s.width - 2 * (s.maxT - s.minT));
          }
          const depth = shape === 'flat' ? s.maxT : shape === 'cylinder' ? s.width : outer - inner * Math.cos(arc / 2);
          if (border > 0) expect(size[1]).toBeCloseTo(depth, 3);
        });

  it('holds at extreme settings', () => {
    const cases: Partial<LithoSettings>[] = [
      { minT: 2, maxT: 2 }, { minT: 0.2, maxT: 12 }, { width: 20, height: 200 }, { width: 200, height: 12, border: 2 },
      { resolution: 5 }, { width: 33.37, height: 41.91, border: 2.13, resolution: 0.37 },
    ];
    for (const shape of shapes) for (const c of cases) if (!lithoProblems(make({ shape, ...c })).length) exported(buildLitho(noise, make({ shape, ...c })));
    for (const arc of [10, 90, 180]) exported(buildLitho(scene, make({ shape: 'curved', arc })));
  });

  it('works with every material preset', () => {
    for (const m of MATERIALS) for (const shape of shapes) {
      const { size } = exported(buildLitho(scene, make({ shape, minT: m.minT, maxT: m.maxT, border: 4 })));
      expect(size[0]).toBeCloseTo(60, 3);
    }
  });

  it('gives a uniform panel the exact volume', () => {
    const { report } = exported(buildLitho(flatGray(1), make({ shape: 'flat', border: 0 })));
    expect(report.volume).toBeCloseTo(60 * 50 * 0.8, 1);
  });

  it('the checker itself notices a hole, a flipped face and a stray copy', () => {
    const soup = decodeSTL(encodeSTL(buildLitho(scene, make({ shape: 'flat' }))));
    expect(checkSoup(soup.slice(9)).ok).toBe(false);
    const flipped = soup.slice();
    flipped.set(soup.subarray(3, 6), 0); flipped.set(soup.subarray(0, 3), 3);
    expect(checkSoup(flipped).ok).toBe(false);
    const extra = new Float32Array(soup.length + 9);
    extra.set(soup); extra.set(soup.subarray(0, 9), soup.length);
    expect(checkSoup(extra).ok).toBe(false);
  });
});

describe('dark is thick, light is thin', () => {
  // Dark left half, light right half; and dark top, light bottom.
  const leftDark: GrayMap = { w: 2, h: 1, data: new Float32Array([0, 1]) };
  const topDark: GrayMap = { w: 1, h: 2, data: new Float32Array([0, 1]) };
  const ray = (s: LithoSettings, soup: Float32Array, u: number, v: number) => {
    const z = s.height * v + 0.013;
    if (s.shape === 'flat') return rayThickness(soup, [(u - 0.5) * s.width + 0.017, -50, z], [0, 1, 0]);
    const { arc } = radii(s);
    const a = (u - 0.5) * arc + 0.0013;
    return rayThickness(soup, [0, 0, z], [Math.sin(a), -Math.cos(a), 0]);
  };
  for (const shape of shapes)
    it(`${shape}: measured through the exported STL, and not mirrored`, () => {
      const s = make({ shape });
      const lr = decodeSTL(encodeSTL(buildLitho(leftDark, s)));
      expect(ray(s, lr, 0.25, 0.5)).toBeCloseTo(3.0, 1);
      expect(ray(s, lr, 0.75, 0.5)).toBeCloseTo(0.8, 1);
      const tb = decodeSTL(encodeSTL(buildLitho(topDark, s)));
      expect(ray(s, tb, 0.5, 0.75)).toBeCloseTo(3.0, 1);
      expect(ray(s, tb, 0.5, 0.25)).toBeCloseTo(0.8, 1);
      const mid = decodeSTL(encodeSTL(buildLitho(flatGray(0.5), s)));
      expect(ray(s, mid, 0.5, 0.5)).toBeCloseTo(1.9, 1);
    });

  it('thickness only ever falls as tone rises', () => {
    let last = Infinity;
    for (let v = 0; v <= 1; v += 0.1) {
      const m = buildLitho(flatGray(v), make({ shape: 'flat', border: 0 }));
      expect(m.thickness![0]).toBeLessThan(last);
      last = m.thickness![0];
    }
  });

  it('invert swaps them; tone controls push the expected way', () => {
    expect(toneValue(0.2, { ...NEUTRAL_TONE, invert: true })).toBeCloseTo(0.8);
    expect(toneValue(0.4, { ...NEUTRAL_TONE, brightness: 0.3 })).toBeGreaterThan(0.4);
    expect(toneValue(0.3, { ...NEUTRAL_TONE, contrast: 0.5 })).toBeLessThan(0.3);
    expect(toneValue(0.4, { ...NEUTRAL_TONE, gamma: 2 })).toBeGreaterThan(0.4);
    for (const v of [0, 0.3, 1]) expect(toneValue(v, NEUTRAL_TONE)).toBeCloseTo(v);
  });

  it('resampling keeps the average', () => {
    const r = resample(noise, 24, 15, true);
    const mean = (d: Float32Array) => d.reduce((a, b) => a + b, 0) / d.length;
    expect(mean(r.data)).toBeCloseTo(mean(noise.data), 1);
  });
});

describe('lamp base', () => {
  const l = DEFAULT_LITHO;
  it('is a closed solid that fits inside and around the cylinder', () => {
    const { size, soup } = exported(buildBase(wasm, l, DEFAULT_BASE));
    const d = baseLayout(l, DEFAULT_BASE);
    expect(size[0]).toBeCloseTo(d.outerR * 2, 2);
    expect(size[2]).toBeCloseTo(d.height, 3);
    expect(d.spigotR).toBeCloseTo(radii(l).inner - 0.3, 6);
    expect(d.grooveR).toBeCloseTo(l.width / 2 + 0.3, 6);
    // Puck pocket: nothing above the floor within its radius; solid just outside it.
    const at = (x: number, y: number) => rayThickness(soup, [x, y, -10], [0, 0, 1]);
    expect(at(-20.01, -5.02)).toBeCloseTo(d.floor, 2);
    expect(at(-31.5, -0.5)).toBeCloseTo(d.height, 2);
  });
  it('seated together, base and cylinder do not collide', () => {
    const solid = (m: Mesh) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
    const lamp = solid(buildLitho(noise, { ...l, resolution: 1 })).translate([0, 0, baseLayout(l, DEFAULT_BASE).seat]);
    expect(solid(buildBase(wasm, l, DEFAULT_BASE)).intersect(lamp).volume()).toBeLessThan(1e-3);
  });
  it('follows puck and slot sizes', () => {
    for (const puckDiameter of [25, 50, 70]) for (const slotWidth of [4, 12])
      exported(buildBase(wasm, l, { ...DEFAULT_BASE, puckDiameter, slotWidth }));
    expect(baseProblems(l, { ...DEFAULT_BASE, puckDiameter: 84 })).toHaveLength(1);
    const max = +baseProblems(l, { ...DEFAULT_BASE, puckDiameter: 84 })[0].match(/[\d.]+/)![0];
    expect(baseProblems(l, { ...DEFAULT_BASE, puckDiameter: max })).toEqual([]);
  });
});

describe('test strip', () => {
  it('is a closed solid whose steps measure what the labels say', () => {
    const { size, soup } = exported(buildStrip(wasm, DEFAULT_STRIP));
    const ts = stripThicknesses(DEFAULT_STRIP);
    expect(ts).toEqual([0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.6, 4]);
    expect(size[0]).toBeCloseTo(ts.length * STRIP_STEP_W, 3);
    ts.forEach((t, i) => {
      const x = (i + 0.5) * STRIP_STEP_W - size[0] / 2 + 0.013;
      expect(rayThickness(soup, [x, -50, 25.01], [0, 1, 0])).toBeCloseTo(t, 3);
    });
  });
  it('holds for other ranges and step counts', () => {
    for (const s of [{ from: 0.2, to: 1, steps: 2 }, { from: 0.5, to: 6, steps: 20 }, { from: 0.35, to: 3.1, steps: 7 }])
      exported(buildStrip(wasm, s));
  });
});

describe('P1S fit', () => {
  it('passes, notes and refuses', () => {
    expect(checkFit([120, 3, 90]).level).toBe('ok');
    expect(checkFit([256, 3, 100]).level).toBe('ok');
    expect(checkFit([300, 3, 100]).level).toBe('note'); // diagonal
    expect(checkFit([400, 3, 100]).level).toBe('over');
    expect(checkFit([100, 3, 252]).level).toBe('note'); // slicer default height
    expect(checkFit([100, 3, 257]).level).toBe('over');
    expect(checkFit([250, 250, 50]).level).toBe('note'); // cutter corner
    expect(checkFit([250, 250, 50], true).level).toBe('ok');
    expect(checkFit([257, 257, 50], true).level).toBe('over');
  });
});
