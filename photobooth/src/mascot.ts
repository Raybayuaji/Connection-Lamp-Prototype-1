import type { GrayImage } from './dither.ts';

/**
 * A shaded smiley, drawn with maths. Stands in for a guest before the camera
 * is on, in the test print, and in the fake camera feed used by the e2e tests.
 * `t` is seconds; it moves the light, the gaze and the blink.
 */
export function drawMascot(width: number, height: number, t: number): GrayImage {
  const data = new Float32Array(width * height);
  const r = height * 0.42;
  const cx = width / 2 + Math.sin(t * 0.9) * width * 0.04;
  const cy = height / 2;
  const lx = Math.cos(t * 0.7) * 0.6;
  const ly = -0.45;
  const lz = Math.sqrt(1 - lx * lx * 0.7 - ly * ly);
  const blink = t % 3.7 < 0.14 ? 0.12 : 1;
  const gaze = Math.sin(t * 0.9) * 0.05;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x - cx) / r;
      const v = (y - cy) / r;
      const d = u * u + v * v;
      let g = 225 - (y / height) * 70;
      if (d < 1) {
        const w = Math.sqrt(1 - d);
        g = 40 + 205 * Math.max(0, u * lx + v * ly + w * lz) ** 0.8;
        for (const side of [-1, 1]) {
          const ex = (u - side * 0.32 - gaze) / 0.1;
          const ey = (v + 0.2) / (0.19 * blink);
          if (ex * ex + ey * ey < 1) g = 8;
          const hx = (u - side * 0.32 - gaze + 0.03) / 0.032;
          const hy = (v + 0.28) / 0.05;
          if (blink === 1 && hx * hx + hy * hy < 1) g = 250;
        }
        const md = Math.hypot(u, v - 0.08);
        if (v > 0.2 && Math.abs(md - 0.52) < 0.055) g = 8;
      } else if (d < 1.03) {
        g = 20;
      }
      data[y * width + x] = g;
    }
  }
  return { width, height, data };
}
