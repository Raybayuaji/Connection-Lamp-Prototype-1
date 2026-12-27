import { grayFromRGBA, toneValue, type GrayMap, type Tone } from '../core/image.ts';

type Source = HTMLCanvasElement;

/** A fixed frame with the picture moving behind it. The frame always has the print's proportions. */
export class Cropper {
  readonly canvas = document.createElement('canvas');
  source!: Source;
  private aspect = 1;
  private cx = 0.5;
  private cy = 0.5;
  /** 1 fills the frame. Below 1 the picture sits inside it on white. */
  zoom = 1;
  onchange = () => {};
  tone!: Tone;

  constructor() {
    const c = this.canvas;
    c.className = 'crop';
    c.tabIndex = 0;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', 'Crop. Drag or use the arrow keys to move the photo, scroll to zoom.');
    c.addEventListener('pointerdown', (e) => c.setPointerCapture(e.pointerId));
    c.addEventListener('pointermove', (e) => {
      if (c.hasPointerCapture(e.pointerId)) this.move(e.movementX / c.clientWidth, e.movementY / c.clientHeight);
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    c.addEventListener('keydown', (e) => {
      const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
      if (!d) return;
      e.preventDefault();
      this.move(d[0] * 0.02, d[1] * 0.02);
    });
  }

  setSource(s: Source) {
    this.source = s;
    this.cx = this.cy = 0.5;
    this.zoom = 1;
  }

  setAspect(a: number) {
    this.aspect = a;
    this.settle();
  }

  /** Smallest zoom: the whole picture just fits. */
  get minZoom() {
    const r = this.source.width / this.source.height / this.aspect;
    return Math.min(r, 1 / r);
  }

  setZoom(z: number) {
    this.zoom = Math.min(8, Math.max(this.minZoom, z));
    this.settle();
    this.onchange();
  }

  /** Visible window, in source pixels. */
  private window() {
    const { width: W, height: H } = this.source;
    const w = Math.min(W, H * this.aspect) / this.zoom;
    return { w, h: w / this.aspect };
  }

  private settle() {
    if (!this.source) return;
    this.zoom = Math.max(this.minZoom, this.zoom);
    const { w, h } = this.window();
    const keep = (c: number, f: number) => (f >= 1 ? 0.5 : Math.min(1 - f / 2, Math.max(f / 2, c)));
    this.cx = keep(this.cx, w / this.source.width);
    this.cy = keep(this.cy, h / this.source.height);
  }

  private move(dx: number, dy: number) {
    const { w, h } = this.window();
    this.cx -= (dx * w) / this.source.width;
    this.cy -= (dy * h) / this.source.height;
    this.settle();
    this.onchange();
  }

  private paint(c: HTMLCanvasElement, w: number, h: number) {
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    const v = this.window();
    const k = w / v.w;
    const { width: W, height: H } = this.source;
    g.drawImage(this.source, w / 2 - this.cx * W * k, h / 2 - this.cy * H * k, W * k, H * k);
    return g.getImageData(0, 0, w, h);
  }

  /** The cropped picture in grey, before tone changes. */
  read(width: number): GrayMap {
    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(w / this.aspect));
    return grayFromRGBA(this.paint(document.createElement('canvas'), w, h).data, w, h);
  }

  /** Redraws the crop frame with the tone applied. */
  render() {
    const w = 640;
    const img = this.paint(this.canvas, w, Math.max(2, Math.round(w / this.aspect)));
    const gray = grayFromRGBA(img.data, img.width, img.height);
    const lut = Uint8ClampedArray.from({ length: 256 }, (_, i) => toneValue(i / 255, this.tone) * 255);
    for (let i = 0; i < gray.data.length; i++) {
      const v = lut[Math.round(gray.data[i] * 255)];
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    this.canvas.getContext('2d')!.putImageData(img, 0, 0);
  }
}

export async function loadPhoto(file: Blob): Promise<Source> {
  const bmp = await createImageBitmap(file); // honours the camera's rotation tag
  const k = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}
