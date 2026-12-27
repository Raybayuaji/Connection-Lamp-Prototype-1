import { inkDensity } from '../bitmap.ts';
import { sleep } from '../sleep.ts';
import { DEFAULT_CUT, encodeEscPos } from './escpos.ts';
import { DOTS_PER_LINE, type PrintJob, type PrintOptions, type Printer } from './types.ts';

/** Rows moved per motor step. 24 dots = one line of text, hence the stutter. */
const STEP_ROWS = 24;

/**
 * Pretends to be a slow, cheap receipt printer. It runs the real encoder, so a
 * job that would fail on hardware fails here too, and keeps only the byte
 * count: no photo outlives the session.
 */
export class MockPrinter implements Printer {
  readonly name = 'Mock printer';
  lastJobBytes = 0;

  /** `wait` is injectable so tests do not have to sit through a print. */
  constructor(private readonly wait: typeof sleep = sleep) {}

  async print({ bitmap, paper }: PrintJob, { onProgress, signal }: PrintOptions = {}): Promise<void> {
    signal?.throwIfAborted();
    if (bitmap.width !== DOTS_PER_LINE[paper]) {
      throw new RangeError(
        `${paper} mm paper needs ${DOTS_PER_LINE[paper]} dots per line, got ${bitmap.width}`,
      );
    }
    this.lastJobBytes = encodeEscPos(bitmap, { cut: DEFAULT_CUT[paper] }).length;
    for (let row = 0; row < bitmap.height; row += STEP_ROWS) {
      const end = Math.min(row + STEP_ROWS, bitmap.height);
      // Real heads slow down on dark bands because they draw more current.
      await this.wait(45 + 60 * inkDensity(bitmap, row, end), signal);
      onProgress?.(end, bitmap.height);
    }
  }
}
