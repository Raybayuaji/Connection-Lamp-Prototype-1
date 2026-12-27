import type { Camera } from './camera.ts';
import { dither } from './dither.ts';
import { drawMascot } from './mascot.ts';
import type { Settings } from './settings.ts';
import { paintBitmap } from './strip.ts';
import { applyTone, blendLevels, measureLevels, type Levels } from './tone.ts';

const FRAME_MS = 1000 / 15;

/**
 * Live, already-dithered mirror of the guest. The dot grid is sized so every
 * dot covers a whole number of screen pixels; otherwise dithering turns to
 * moire.
 */
export class Preview {
  private target: HTMLCanvasElement | null = null;
  private levels: Levels | null = null;
  private last = 0;

  constructor(
    private readonly camera: Camera,
    private readonly settings: () => Settings,
  ) {
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      if (!this.target || now - this.last < FRAME_MS - 4) return;
      this.last = now;
      this.draw(this.target, now / 1000);
    };
    requestAnimationFrame(loop);
  }

  /** Draw into this canvas, sized to fill its parent. null pauses. */
  show(target: HTMLCanvasElement | null): void {
    this.target = target;
  }

  private draw(canvas: HTMLCanvasElement, t: number): void {
    const box = canvas.parentElement!;
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min(box.clientWidth, box.clientHeight * 1.5) * dpr;
    if (fit < 30) return;
    const zoom = Math.max(1, Math.round(fit / 400));
    const width = Math.floor(fit / zoom);
    const height = Math.floor((width * 2) / 3);

    const { contrast, dither: mode } = this.settings();
    const gray = this.camera.live
      ? this.camera.grab(width, height, true)
      : drawMascot(width, height, t);
    const measured = measureLevels(gray);
    this.levels = this.levels ? blendLevels(this.levels, measured, 0.15) : measured;
    paintBitmap(canvas, dither(applyTone(gray, this.levels, contrast), mode));
    canvas.style.width = `${(width * zoom) / dpr}px`;
    canvas.style.height = `${(height * zoom) / dpr}px`;
  }
}
