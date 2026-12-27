/** Bambu Lab P1S. Sources and what they confirm are listed in the README. */
export const P1S = {
  name: 'Bambu Lab P1S',
  x: 256,
  y: 256,
  z: 256,
  /** Bambu Studio's stock printable height; the last 6 mm must be unlocked in printer settings. */
  slicerZ: 250,
  /** Front-left corner kept clear for the filament cutter. */
  cutter: { x: 18, y: 28 },
};

export type FitLevel = 'ok' | 'note' | 'over';
export interface Fit { level: FitLevel; message: string }

/** Checks a part standing as exported. `round` marks a circular footprint, which misses the corners. */
export function checkFit([w, d, h]: readonly number[], round = false): Fit {
  const p = P1S;
  const e = 0.01;
  const f = (n: number) => String(Math.round(n * 10) / 10);
  if (h > p.z + e) return { level: 'over', message: `${f(h)} mm tall. The P1S stops at ${p.z} mm.` };
  const straight = w <= p.x + e && d <= p.y + e;
  // A long thin part can still lie corner to corner, away from the cutter.
  const diagonal = (w + d) / Math.SQRT2 <= p.x + e;
  if (!straight && !diagonal)
    return { level: 'over', message: `${f(Math.max(w, d))} mm across. The P1S bed is ${p.x} × ${p.y} mm.` };
  const notes: string[] = [];
  if (!straight) notes.push('Fits only turned 45° on the plate, back left to front right.');
  else if (w > p.x - p.cutter.x + e && d > p.y - p.cutter.y + e && !round)
    notes.push(`Covers the front-left ${p.cutter.x} × ${p.cutter.y} mm the filament cutter needs. Bambu Studio will refuse it by default.`);
  if (h > p.slicerZ + e) notes.push(`Over ${p.slicerZ} mm tall. Raise the printable height in Bambu Studio first.`);
  return notes.length ? { level: 'note', message: notes.join(' ') } : { level: 'ok', message: 'Fits the P1S.' };
}
