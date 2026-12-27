import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Mesh } from './mesh.ts';
import { radii, type BaseSettings, type LithoSettings, type StripSettings } from './settings.ts';

const LIP = 5; // how far the spigot rises into the lamp
const RIM = 3; // height of the outer rim that hides the light gap
const RIM_WALL = 2.4;
const FLOOR = 3; // under the puck
const ROOF = 2.4; // material left above the cable slot, under the lamp wall
const SPIGOT_WALL = 2;

export function baseLayout(l: LithoSettings, b: BaseSettings) {
  const r = radii({ ...l, shape: 'cylinder' });
  const spigotR = r.inner - b.clearance;
  const grooveR = r.outer + b.clearance;
  const outerR = grooveR + RIM_WALL;
  const pocketR = b.puckDiameter / 2 + b.clearance;
  const height = Math.max(FLOOR + b.puckHeight, b.slotHeight + ROOF + LIP);
  return { spigotR, grooveR, outerR, pocketR, height, seat: height - LIP, floor: FLOOR };
}

export function baseProblems(l: LithoSettings, b: BaseSettings): string[] {
  if (Object.values(b).some((n) => !Number.isFinite(n))) return ['Every base size needs a number.'];
  const out: string[] = [];
  if (b.puckDiameter <= 0 || b.puckHeight <= 0) out.push('The puck needs a diameter and a height.');
  if (b.clearance < 0) out.push('The fit gap can’t be negative.');
  if (b.slotWidth < 1 || b.slotWidth >= b.puckDiameter) out.push('The cable slot must be at least 1 mm wide and narrower than the puck.');
  if (b.slotHeight <= FLOOR) out.push(`The cable slot must be taller than ${FLOOR} mm to reach the puck.`);
  if (b.slotHeight >= FLOOR + b.puckHeight) out.push('The cable slot must be lower than the top of the puck.');
  if (out.length) return out;
  const d = baseLayout(l, b);
  const largest = Math.floor((d.spigotR - SPIGOT_WALL - b.clearance) * 20) / 10;
  if (d.pocketR > d.spigotR - SPIGOT_WALL + 1e-9)
    out.push(largest > 0 ? `This lamp takes a puck up to ${largest} mm across.` : 'This lamp is too narrow for a base.');
  return out;
}

function toMesh(m: Manifold): Mesh {
  const g = m.getMesh();
  const n = g.vertProperties.length / g.numProp;
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let a = 0; a < 3; a++) positions[i * 3 + a] = g.vertProperties[i * g.numProp + a];
  return { positions, indices: new Uint32Array(g.triVerts) };
}

/** Lamp base: groove for the cylinder, pocket for the puck, cable slot open underneath at the back. */
export function buildBase(wasm: ManifoldToplevel, l: LithoSettings, b: BaseSettings): Mesh {
  const problems = baseProblems(l, b);
  if (problems.length) throw new Error(problems.join(' '));
  const { Manifold, CrossSection } = wasm;
  const d = baseLayout(l, b);
  const ch = 0.6; // bevels: elephant's foot below, easy entry above
  const body = new CrossSection([[
    [0, 0], [d.outerR - ch, 0], [d.outerR, ch], [d.outerR, d.seat + RIM], [d.grooveR, d.seat + RIM],
    [d.grooveR, d.seat], [d.spigotR, d.seat], [d.spigotR, d.height - ch], [d.spigotR - ch, d.height], [0, d.height],
  ]]).revolve(192);
  const pocket = Manifold.cylinder(d.height, d.pocketR, d.pocketR, 192).translate([0, 0, d.floor]);
  const slot = Manifold.cube([b.slotWidth, d.outerR + 5, b.slotHeight + 1]).translate([-b.slotWidth / 2, 0, -1]);
  return toMesh(body.subtract(pocket).subtract(slot));
}

export const STRIP_STEP_W = 12;
const STRIP_WINDOW_H = 22;
const STRIP_FOOT_H = 11;
const STRIP_FOOT_T = 5;

export function stripThicknesses(s: StripSettings): number[] {
  return Array.from({ length: s.steps }, (_, i) =>
    Math.round((s.from + ((s.to - s.from) * i) / (s.steps - 1)) * 100) / 100);
}

export function stripProblems(s: StripSettings): string[] {
  if (Object.values(s).some((n) => !Number.isFinite(n))) return ['Every strip size needs a number.'];
  if (!Number.isInteger(s.steps) || s.steps < 2 || s.steps > 20) return ['Use between 2 and 20 steps.'];
  if (s.from < 0.2) return ['Start the strip at 0.2 mm or thicker.'];
  if (s.to <= s.from) return ['The strip must end thicker than it starts.'];
  return [];
}

// Seven segments: top, upper right, lower right, bottom, lower left, upper left, middle.
const DIGITS = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];

/** Test strip, standing like the lamp will. Flat back, steps on the front, thickness in raised digits. */
export function buildStrip(wasm: ManifoldToplevel, s: StripSettings): Mesh {
  const problems = stripProblems(s);
  if (problems.length) throw new Error(problems.join(' '));
  const { Manifold } = wasm;
  const ts = stripThicknesses(s);
  const footT = Math.max(STRIP_FOOT_T, s.to + 1);
  const total = ts.length * STRIP_STEP_W;
  const parts: Manifold[] = [];
  // Box given by its lower-left corner; y is thickness forward from the flat back.
  const box = (x: number, z: number, w: number, h: number, t: number, back = 0) =>
    parts.push(Manifold.cube([w, t - back, h]).translate([x - total / 2, -t, z]));
  box(0, 0, total, STRIP_FOOT_H, footT);
  ts.forEach((t, i) => {
    const x0 = i * STRIP_STEP_W;
    box(x0, STRIP_FOOT_H - 1, STRIP_STEP_W, STRIP_WINDOW_H + 1, t);
    const dw = 2.6, dh = 5, p = 0.8, gap = 0.7; // digit width, height, pen, spacing
    const text = t.toFixed(Number.isInteger(Math.round(t * 1000) / 100) ? 1 : 2);
    const widths = [...text].map((c) => (c === '.' ? p : dw));
    let x = x0 + (STRIP_STEP_W - widths.reduce((a, b) => a + b, 0) - gap * (text.length - 1)) / 2;
    const z = (STRIP_FOOT_H - dh) / 2;
    const seg = (sx: number, sz: number, w: number, h: number) => box(x + sx, z + sz, w, h, footT + 0.6, footT - 0.5);
    [...text].forEach((c, n) => {
      if (c === '.') seg(0, 0, p, p);
      else {
        const on = DIGITS[+c];
        const half = (dh + p) / 2;
        if (on[0] === '1') seg(0, dh - p, dw, p);
        if (on[1] === '1') seg(dw - p, dh - half, p, half);
        if (on[2] === '1') seg(dw - p, 0, p, half);
        if (on[3] === '1') seg(0, 0, dw, p);
        if (on[4] === '1') seg(0, 0, p, half);
        if (on[5] === '1') seg(0, dh - half, p, half);
        if (on[6] === '1') seg(0, (dh - p) / 2, dw, p);
      }
      x += widths[n] + gap;
    });
  });
  return toMesh(Manifold.union(parts));
}
