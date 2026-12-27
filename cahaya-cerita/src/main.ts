import '@fontsource/alegreya/latin-500.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import './style.css';
import type { ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { applyTone, makeTestImage, NEUTRAL_TONE, type GrayMap, type Tone } from './core/image.ts';
import { buildLitho, triangleCount } from './core/litho.ts';
import { bounds, type Mesh } from './core/mesh.ts';
import { checkFit, type FitLevel } from './core/printer.ts';
import {
  DEFAULT_BASE, DEFAULT_LITHO, DEFAULT_STRIP, imageArea, lithoAdvice, lithoProblems, MATERIALS, radii, SHAPE_SIZE,
  unrolledWidth, type Shape,
} from './core/settings.ts';
import { baseLayout, baseProblems, buildBase, buildStrip, stripProblems } from './core/solids.ts';
import { encodeSTL, stlBytes } from './core/stl.ts';
import { check, choice, el, heading, hint, num, quiet, slide } from './ui/controls.ts';
import { Cropper, loadPhoto } from './ui/crop.ts';
import { Stage } from './ui/stage.ts';

type PartName = 'picture' | 'base' | 'strip';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const litho = { ...DEFAULT_LITHO };
const base = { ...DEFAULT_BASE };
const strip = { ...DEFAULT_STRIP };
const tone: Tone = { ...NEUTRAL_TONE };
let material = MATERIALS[0];
let part: PartName = 'picture';
let lit = true;
let strength = 1;
let photoName = '';
let photoError = '';
/** Cropped picture before tone, kept until the crop changes. */
let cropped: GrayMap | null = null;

const stage = new Stage($<HTMLCanvasElement>('view'));
const crop = new Cropper();
crop.tone = tone;

let solids: Promise<ManifoldToplevel> | undefined;
const loadSolids = () =>
  (solids ??= import('manifold-3d').then(async ({ default: init }) => {
    const w = await init({ locateFile: () => wasmUrl });
    w.setup();
    return w;
  }));

function openingPicture() {
  const g = makeTestImage(1500, 500);
  const c = el('canvas', { width: g.w, height: g.h });
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(g.w, g.h);
  g.data.forEach((v, i) => img.data.set([v * 255, v * 255, v * 255, 255], i * 4));
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ---------- work out what to show ---------- */

let timer = 0;
let turn = 0;
function refresh(delay = 40) {
  clearTimeout(timer);
  timer = window.setTimeout(update, delay);
}

function picture(resolution: number): GrayMap {
  const want = Math.min(2400, Math.max(64, imageArea(litho).w / resolution));
  if (!cropped || cropped.w < want - 1) cropped = crop.read(want);
  return applyTone(cropped, tone);
}

/** Lets the strip glow by its own depth: front faces know how far they are from the flat back. */
function withDepth(m: Mesh): Mesh {
  const n = m.positions.length / 3;
  const thickness = new Float32Array(n);
  const inner = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    thickness[i] = -m.positions[i * 3 + 1];
    inner[i] = thickness[i] < 1e-4 ? 1 : 0;
  }
  return { ...m, thickness, inner };
}

const mm = (n: number) => String(Math.round(n * 10) / 10);

function report(level: FitLevel, dims: string, lines: string[], canSave: boolean) {
  $('dims').textContent = dims;
  const fit = $('fit');
  fit.className = level;
  fit.textContent = lines.join('\n');
  $<HTMLButtonElement>('save').disabled = !canSave;
}

function reportMesh(m: Mesh, triangles: number, round: boolean, extra: string[] = []) {
  const { size } = bounds(m.positions);
  const fit = checkFit(size, round);
  const level = fit.level === 'ok' && extra.length ? 'note' : fit.level;
  const bytes = stlBytes(triangles);
  const weight = bytes < 1e6 ? `${Math.ceil(bytes / 1000)} kB` : `${(bytes / 1e6).toFixed(0)} MB`;
  report(level, `${mm(size[0])} × ${mm(size[1])} × ${mm(size[2])} mm, ${weight}`, [fit.message, ...extra], true);
}

async function update() {
  const mine = ++turn;
  const failed = part === 'picture' ? lithoProblems(litho)
    : part === 'strip' ? stripProblems(strip)
    : litho.shape !== 'cylinder' ? ['The base is made for the cylinder.']
    : [...lithoProblems(litho), ...baseProblems(litho, base)];
  if (failed.length) return report('over', 'Can’t build this yet', failed, false);

  if (part === 'picture') {
    const a = imageArea(litho);
    crop.setAspect(a.w / a.h);
    crop.render();
    zoomSync();
    // The preview uses fewer points than the file when the file is very fine.
    const resolution = Math.max(litho.resolution, Math.sqrt((unrolledWidth(litho) * litho.height) / 220_000));
    const m = buildLitho(picture(resolution), litho, resolution);
    const cylinder = litho.shape === 'cylinder';
    const parts = [{ mesh: m, lift: 0, opaque: false }];
    let puckZ = 0;
    if (cylinder && !baseProblems(litho, base).length) {
      const w = await loadSolids();
      if (mine !== turn) return;
      const d = baseLayout(litho, base);
      parts[0].lift = d.seat;
      puckZ = d.height;
      parts.push({ mesh: buildBase(w, litho, base), lift: 0, opaque: true });
    }
    stage.show(parts, `picture-${litho.shape}`);
    stage.setLook({ k: material.k, strength, radius: cylinder ? radii(litho).inner : 0, puckZ });
    reportMesh(m, triangleCount(litho), cylinder, lithoAdvice(litho, material));
    return;
  }
  const w = await loadSolids();
  if (mine !== turn) return;
  const m = part === 'base' ? buildBase(w, litho, base) : buildStrip(w, strip);
  stage.show([{ mesh: part === 'strip' ? withDepth(m) : m, opaque: part === 'base' }], part);
  stage.setLook({ k: material.k, strength, radius: 0, puckZ: 0 });
  reportMesh(m, m.indices.length / 3, part === 'base');
}

/* ---------- controls ---------- */

const PARTS: [PartName, string, string][] = [
  ['picture', 'Picture', 'Save picture STL'], ['base', 'Lamp base', 'Save base STL'], ['strip', 'Test strip', 'Save strip STL'],
];
const SHAPES: { id: Shape; label: string; art: string }[] = [
  { id: 'flat', label: 'Flat', art: '<path d="M8 6h30v28H8z"/>' },
  { id: 'curved', label: 'Curved', art: '<path d="M7 5q16 7 32 0v28q-16 7-32 0z"/>' },
  { id: 'cylinder', label: 'Cylinder', art: '<path d="M11 8v24c0 5 24 5 24 0V8"/><ellipse cx="23" cy="8" rx="12" ry="4"/>' },
];

let zoomInput: HTMLInputElement | null = null;
function zoomSync() {
  if (!zoomInput) return;
  zoomInput.min = String(Math.log2(crop.minZoom));
  zoomInput.value = String(Math.log2(crop.zoom));
  (zoomInput.nextElementSibling as HTMLElement).textContent = `${crop.zoom.toFixed(1)}×`;
}

const set = <T extends object, K extends keyof T>(o: T, k: K) => (v: T[K]) => { o[k] = v; refresh(); };

function sizeChanged<K extends keyof typeof litho>(k: K) {
  return (v: (typeof litho)[K]) => { litho[k] = v; cropped = null; refresh(120); };
}

function pictureControls(): Node[] {
  const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
  const zoom = slide('Zoom', 0, -3, 3, 0.01, () => '', (v) => crop.setZoom(2 ** v));
  zoomInput = zoom.querySelector('input');
  const picker = el('select', { ariaLabel: 'Material' });
  for (const [kind, label] of [['filament', 'Filament'], ['resin', 'Resin']] as const) {
    const g = el('optgroup', { label });
    for (const m of MATERIALS.filter((m) => m.kind === kind)) g.append(el('option', { value: m.id, selected: m === material }, m.name));
    picker.append(g);
  }
  picker.onchange = () => {
    material = MATERIALS.find((m) => m.id === picker.value)!;
    litho.minT = material.minT;
    litho.maxT = material.maxT;
    cropped = null;
    renderControls();
  };
  return [
    heading('Photo'),
    crop.canvas,
    el('div', { className: 'row' },
      quiet(photoName ? 'Change photo' : 'Choose a photo', () => $('file').click()),
      quiet('Fit height to photo', () => {
        // Undo the border and unrolling so the whole picture shows.
        const h = imageArea(litho).w / (crop.source.width / crop.source.height) + 2 * litho.border;
        litho.height = Math.round(h * 10) / 10;
        crop.zoom = 1;
        cropped = null;
        renderControls();
      })),
    ...(photoError ? [hint(photoError)] : photoName ? [] : [hint('This one is a drawing to start with.')]),
    zoom,
    slide('Brightness', tone.brightness, -1, 1, 0.01, pct, set(tone, 'brightness')),
    slide('Contrast', tone.contrast, -1, 1, 0.01, pct, set(tone, 'contrast')),
    slide('Gamma', tone.gamma, 0.3, 3, 0.01, (v) => v.toFixed(2), set(tone, 'gamma')),
    el('div', { className: 'row' },
      check('Invert', tone.invert, set(tone, 'invert')),
      quiet('Reset tone', () => { Object.assign(tone, NEUTRAL_TONE); renderControls(); })),
    heading('Shape'),
    choice('shape', 'Shape', SHAPES, litho.shape, (v) => {
      litho.shape = v;
      Object.assign(litho, SHAPE_SIZE[v]);
      crop.zoom = 1;
      cropped = null;
      renderControls();
      document.querySelector<HTMLInputElement>('input[name=shape]:checked')?.focus();
    }),
    heading('Material'),
    picker,
    num('Thinnest, for white', 'mm', litho.minT, 0.1, sizeChanged('minT')),
    num('Thickest, for black', 'mm', litho.maxT, 0.1, sizeChanged('maxT')),
    hint('These are starting points. Print the test strip to find your own.'),
    heading('Size'),
    num(litho.shape === 'cylinder' ? 'Outer diameter' : 'Width', 'mm', litho.width, 1, sizeChanged('width')),
    num('Height', 'mm', litho.height, 1, sizeChanged('height')),
    ...(litho.shape === 'curved' ? [num('Curve', '°', litho.arc, 5, sizeChanged('arc'))] : []),
    num(litho.shape === 'cylinder' ? 'Border, top and bottom' : 'Border', 'mm', litho.border, 0.5, sizeChanged('border')),
    num('Detail, distance between points', 'mm', litho.resolution, 0.05, sizeChanged('resolution')),
    heading('Preview light'),
    slide('Strength', strength, 0.3, 2, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => { strength = v; refresh(); }),
  ];
}

function baseControls(): Node[] {
  if (litho.shape !== 'cylinder')
    return [heading('Lamp base'), hint('The base holds the cylinder lamp.'), quiet('Change the shape to cylinder', () => {
      litho.shape = 'cylinder';
      Object.assign(litho, SHAPE_SIZE.cylinder);
      cropped = null;
      renderControls();
    })];
  return [
    heading('Lamp base'),
    hint(`Sized for the ${mm(litho.width)} mm cylinder. The lamp drops into the groove, and the puck sits in the middle facing up.`),
    num('Puck diameter', 'mm', base.puckDiameter, 1, set(base, 'puckDiameter')),
    num('Puck height', 'mm', base.puckHeight, 1, set(base, 'puckHeight')),
    num('Cable slot width', 'mm', base.slotWidth, 1, set(base, 'slotWidth')),
    num('Cable slot height', 'mm', base.slotHeight, 1, set(base, 'slotHeight')),
    num('Gap for fit, each side', 'mm', base.clearance, 0.05, set(base, 'clearance')),
    hint('Measure your puck first. Its plug has to pass through the slot in the floor, or the cable has to come off.'),
  ];
}

function stripControls(): Node[] {
  return [
    heading('Test strip'),
    hint('Print it standing, in the material and with the settings you will use for the picture. Then hold it over your lamp in a dark room.'),
    num('Thinnest step', 'mm', strip.from, 0.1, set(strip, 'from')),
    num('Thickest step', 'mm', strip.to, 0.1, set(strip, 'to')),
    num('Steps', '', strip.steps, 1, set(strip, 'steps')),
    heading('Read it'),
    hint('For white, take the thinnest step that is even, without pinholes or a visible bulb.'),
    hint('For black, take the first step that looks as dark as the one after it.'),
    num('Thinnest, for white', 'mm', litho.minT, 0.1, sizeChanged('minT')),
    num('Thickest, for black', 'mm', litho.maxT, 0.1, sizeChanged('maxT')),
  ];
}

function renderControls() {
  zoomInput = null;
  $('parts').replaceChildren(...PARTS.map(([id, label]) => {
    const b = el('button', { type: 'button' }, label);
    b.setAttribute('aria-current', String(id === part));
    b.onclick = () => {
      part = id;
      renderControls();
      document.querySelector('.panel')!.scrollTop = 0;
      document.querySelector<HTMLElement>('nav [aria-current=true]')?.focus({ preventScroll: true });
    };
    return b;
  }));
  $('controls').replaceChildren(...(part === 'picture' ? pictureControls() : part === 'base' ? baseControls() : stripControls()));
  $('save').textContent = PARTS.find((p) => p[0] === part)![2];
  refresh(0);
}

/* ---------- photo in, STL out ---------- */

async function usePhoto(file?: File | null) {
  if (!file) return;
  try {
    crop.setSource(await loadPhoto(file));
    photoName = file.name;
    photoError = '';
  } catch {
    photoError = 'This browser can’t open that file. Try a JPEG, PNG or WebP.';
  }
  cropped = null;
  part = 'picture';
  renderControls();
}

async function save() {
  const button = $<HTMLButtonElement>('save');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Making the file…';
  await new Promise((r) => setTimeout(r, 30)); // let the label paint first
  try {
    let m: Mesh;
    let name: string;
    const story = photoName.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40) || 'drawing';
    if (part === 'picture') {
      m = buildLitho(picture(litho.resolution), litho);
      name = `${story}-${litho.shape}-${mm(litho.width)}x${mm(litho.height)}mm`;
    } else if (part === 'base') {
      m = buildBase(await loadSolids(), litho, base);
      name = `lamp-base-${mm(litho.width)}mm-puck-${mm(base.puckDiameter)}mm`;
    } else {
      m = buildStrip(await loadSolids(), strip);
      name = `test-strip-${mm(strip.from)}-${mm(strip.to)}mm`;
    }
    const url = URL.createObjectURL(new Blob([encodeSTL(m)], { type: 'model/stl' }));
    el('a', { href: url, download: `${name}.stl` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    $('fit').className = 'over';
    $('fit').textContent = `The file couldn’t be made. ${(e as Error).message}`;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function setLight(on: boolean) {
  lit = on;
  document.documentElement.dataset.lit = String(on);
  const b = $('light');
  b.setAttribute('aria-pressed', String(on));
  b.querySelector('span')!.textContent = on ? 'Light on' : 'Light off';
  stage.setLit(on);
}

const file = $<HTMLInputElement>('file');
file.onchange = () => { usePhoto(file.files?.[0]); file.value = ''; };
$('save').onclick = save;
$('light').onclick = () => setLight(!lit);
$('controls').addEventListener('submit', (e) => e.preventDefault());
let depth = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); depth++; document.body.classList.add('dropping'); });
addEventListener('dragleave', () => { if (--depth <= 0) document.body.classList.remove('dropping'); });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  depth = 0;
  document.body.classList.remove('dropping');
  usePhoto(e.dataTransfer?.files[0]);
});
crop.onchange = () => { cropped = null; refresh(); };

crop.setSource(openingPicture());
setLight(true);
renderControls();
