// Writes samples/: a test image and one STL of each kind, then re-reads and checks every file.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Module from 'manifold-3d';
import { PNG } from 'pngjs';
import { checkSoup } from '../src/core/check.ts';
import { grayFromRGBA, makeTestImage, type GrayMap } from '../src/core/image.ts';
import { buildLitho } from '../src/core/litho.ts';
import { bounds, type Mesh } from '../src/core/mesh.ts';
import { checkFit } from '../src/core/printer.ts';
import { DEFAULT_BASE, DEFAULT_LITHO, DEFAULT_STRIP } from '../src/core/settings.ts';
import { buildBase, buildStrip } from '../src/core/solids.ts';
import { decodeSTL, encodeSTL } from '../src/core/stl.ts';

const dir = new URL('../samples/', import.meta.url);
mkdirSync(dir, { recursive: true });

function image(name: string, w: number, h: number): GrayMap {
  const g = makeTestImage(w, h);
  const png = new PNG({ width: w, height: h });
  g.data.forEach((v, i) => png.data.set([v * 255, v * 255, v * 255, 255].map(Math.round), i * 4));
  writeFileSync(new URL(name, dir), PNG.sync.write(png));
  const back = PNG.sync.read(readFileSync(new URL(name, dir))); // go through the real file
  return grayFromRGBA(back.data, w, h);
}

const wide = image('test-image.png', 1200, 900);
const wrap = image('test-image-wrap.png', 1500, 500);
const wasm = await Module();
wasm.setup();

// Slightly coarser than the app's 0.3 mm default, to keep the repository small.
const cylinder = { ...DEFAULT_LITHO, resolution: 0.6 };
const files: [string, Mesh, boolean][] = [
  ['flat-100x75mm.stl', buildLitho(wide, { ...DEFAULT_LITHO, shape: 'flat', width: 100, height: 75, resolution: 0.4 }), false],
  ['curved-100x80mm.stl', buildLitho(wide, { ...DEFAULT_LITHO, shape: 'curved', width: 100, height: 80, resolution: 0.4 }), false],
  ['cylinder-90x100mm.stl', buildLitho(wrap, cylinder), true],
  ['lamp-base-90mm-puck-60mm.stl', buildBase(wasm, cylinder, DEFAULT_BASE), true],
  ['test-strip-0.4-4mm.stl', buildStrip(wasm, DEFAULT_STRIP), false],
];
let bad = 0;
for (const [name, mesh, round] of files) {
  writeFileSync(new URL(name, dir), new Uint8Array(encodeSTL(mesh)));
  const raw = readFileSync(new URL(name, dir));
  const soup = decodeSTL(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer);
  const r = checkSoup(soup);
  const { size } = bounds(soup);
  if (!r.ok) bad++;
  console.log(`${r.ok ? 'closed ' : 'BROKEN '} ${name.padEnd(30)} ${size.map((v) => v.toFixed(2)).join(' x ')} mm  ${r.triangles} triangles  ${(r.volume / 1000).toFixed(1)} cm3  ${(raw.length / 1e6).toFixed(1)} MB  ${checkFit(size, round).message}`);
}
process.exitCode = bad ? 1 : 0;
