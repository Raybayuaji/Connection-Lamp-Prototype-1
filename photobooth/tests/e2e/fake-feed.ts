import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawMascot } from '../../src/mascot.ts';

export const FEED = join(dirname(fileURLToPath(import.meta.url)), '.tmp', 'feed.y4m');

/**
 * Writes a looping raw video that Chromium plays as if it were a webcam: the
 * mascot, underexposed like a dim party, with a black block on the left edge
 * only so the tests can tell whether the photo came out mirrored.
 */
export default function makeFeed(): void {
  const [w, h, fps, frames] = [640, 480, 10, 40];
  mkdirSync(dirname(FEED), { recursive: true });
  const file = openSync(FEED, 'w');
  writeSync(file, `YUV4MPEG2 W${w} H${h} F${fps}:1 Ip A1:1 C420jpeg\n`);
  const chroma = Buffer.alloc((w * h) / 2, 128);
  for (let f = 0; f < frames; f++) {
    const { data } = drawMascot(w, h, f / fps);
    const luma = Buffer.alloc(w * h);
    for (let i = 0; i < luma.length; i++) luma[i] = i % w < 60 ? 0 : data[i] * 0.6;
    writeSync(file, 'FRAME\n');
    writeSync(file, luma);
    writeSync(file, chroma);
  }
  closeSync(file);
}
