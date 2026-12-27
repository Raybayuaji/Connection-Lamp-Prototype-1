import type { MonoBitmap } from '../bitmap.ts';

export type PaperWidth = 58 | 80;

/** Printable dots per line at 203 dpi (8 dots/mm). */
export const DOTS_PER_LINE: Record<PaperWidth, number> = { 58: 384, 80: 576 };

export interface PrintJob {
  bitmap: MonoBitmap;
  paper: PaperWidth;
}

export interface PrintOptions {
  /** Called as paper comes out. Drives the on-screen animation and sound. */
  onProgress?: (rowsPrinted: number, totalRows: number) => void;
  signal?: AbortSignal;
}

/**
 * Everything the booth knows about output. A hardware printer implements this
 * and nothing else in the app has to change; see docs/PRINTING.md.
 */
export interface Printer {
  readonly name: string;
  /** Resolves when the whole job is out; rejects on failure or abort. */
  print(job: PrintJob, options?: PrintOptions): Promise<void>;
}
