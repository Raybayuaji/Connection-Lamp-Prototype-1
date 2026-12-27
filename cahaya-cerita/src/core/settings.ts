export type Shape = 'flat' | 'curved' | 'cylinder';

export interface LithoSettings {
  shape: Shape;
  /** Overall width in mm. Chord across a curved panel, outer diameter of a cylinder. */
  width: number;
  height: number;
  minT: number;
  maxT: number;
  border: number;
  /** Distance between samples, mm. */
  resolution: number;
  /** Arc of the curved panel, degrees. */
  arc: number;
}

export interface BaseSettings {
  puckDiameter: number;
  puckHeight: number;
  slotWidth: number;
  slotHeight: number;
  /** Gap per side between the lamp and the base, and round the puck, mm. */
  clearance: number;
}

export interface StripSettings {
  from: number;
  to: number;
  steps: number;
}

export interface Material {
  id: string;
  name: string;
  kind: 'filament' | 'resin';
  minT: number;
  maxT: number;
  /** Assumed attenuation per mm. Preview only; it never changes the exported mesh. */
  k: number;
}

// Starting points, not measurements. The test strip exists to replace them.
export const MATERIALS: Material[] = [
  { id: 'pla-white', name: 'White PLA', kind: 'filament', minT: 0.8, maxT: 3.0, k: 1.0 },
  { id: 'petg-white', name: 'White PETG', kind: 'filament', minT: 0.8, maxT: 3.4, k: 0.85 },
  { id: 'pla-natural', name: 'Natural PLA', kind: 'filament', minT: 1.0, maxT: 4.2, k: 0.6 },
  { id: 'resin-white', name: 'White resin', kind: 'resin', minT: 0.6, maxT: 3.6, k: 0.85 },
  { id: 'resin-translucent', name: 'Translucent resin', kind: 'resin', minT: 1.0, maxT: 4.5, k: 0.55 },
];

export const DEFAULT_LITHO: LithoSettings = {
  shape: 'cylinder', width: 90, height: 100, minT: 0.8, maxT: 3.0, border: 3, resolution: 0.3, arc: 100,
};

export const SHAPE_SIZE: Record<Shape, { width: number; height: number }> = {
  flat: { width: 120, height: 90 },
  curved: { width: 120, height: 100 },
  cylinder: { width: 90, height: 100 },
};

export const DEFAULT_BASE: BaseSettings = {
  puckDiameter: 60, puckHeight: 12, slotWidth: 10, slotHeight: 6, clearance: 0.3,
};

export const DEFAULT_STRIP: StripSettings = { from: 0.4, to: 4.0, steps: 10 };

export interface Radii { outer: number; inner: number; arc: number }

/** Radii of the bent shapes. The inner face is smooth; the relief grows outward from it. */
export function radii(s: LithoSettings): Radii {
  const arc = s.shape === 'cylinder' ? Math.PI * 2 : (s.arc * Math.PI) / 180;
  const outer = s.shape === 'cylinder' ? s.width / 2 : s.width / (2 * Math.sin(arc / 2));
  return { outer, inner: outer - s.maxT, arc };
}

/** Length of the surface once unrolled, at mid-thickness. */
export function unrolledWidth(s: LithoSettings): number {
  if (s.shape === 'flat') return s.width;
  const r = radii(s);
  return r.arc * (r.outer + r.inner) / 2;
}

/** The picture's size on the surface, inside the border. A cylinder has no side border. */
export function imageArea(s: LithoSettings): { w: number; h: number } {
  const w = unrolledWidth(s);
  return { w: s.shape === 'cylinder' ? w : w - 2 * s.border, h: s.height - 2 * s.border };
}

export const MAX_NODES = 4_000_000;

/** Plain-language reasons a lithophane can't be built. Empty means it can. */
export function lithoProblems(s: LithoSettings): string[] {
  const out: string[] = [];
  const nums = [s.width, s.height, s.minT, s.maxT, s.border, s.resolution, s.arc];
  if (nums.some((n) => !Number.isFinite(n))) return ['Every size needs a number.'];
  if (s.width <= 0 || s.height <= 0) out.push('Width and height must be above zero.');
  if (s.minT <= 0) out.push('The thinnest part must be above zero.');
  if (s.maxT < s.minT) out.push('The thickest part must be at least as thick as the thinnest.');
  if (s.border < 0) out.push('The border can’t be negative.');
  if (s.resolution < 0.05) out.push('Detail must be 0.05 mm or coarser.');
  if (s.shape === 'curved' && (s.arc < 10 || s.arc > 180)) out.push('The curve must be between 10° and 180°.');
  if (out.length) return out;
  if (s.shape !== 'flat' && radii(s).inner < 2) out.push('Too narrow for this thickness. Make it wider or thinner.');
  const a = imageArea(s);
  if (a.w < 4 * s.resolution || a.h < 4 * s.resolution) out.push('The border leaves no room for the picture.');
  if ((unrolledWidth(s) / s.resolution) * (s.height / s.resolution) > MAX_NODES)
    out.push('Too much detail for this size. Use a coarser detail setting.');
  return out;
}

export function lithoAdvice(s: LithoSettings, m: Material): string[] {
  const out: string[] = [];
  if (m.kind === 'resin') out.push('The P1S prints filament. Resin presets are for a resin printer.');
  else if (s.minT < 0.8) out.push('Under 0.8 mm is thinner than two passes of a 0.4 mm nozzle. Expect gaps.');
  if (s.border > 0 && s.border < s.maxT - s.minT)
    out.push('The border is narrower than the relief is deep, so its top edge overhangs more than 45°.');
  return out;
}
