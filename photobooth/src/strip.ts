import { code39 } from './barcode.ts';
import { blit, type MonoBitmap } from './bitmap.ts';
import { DOTS_PER_LINE, type PaperWidth } from './printer/types.ts';
import { columns, rupiah, wrap, type Receipt } from './receipt.ts';
import type { Bilingual } from './content.ts';

const MONO = '"IBM Plex Mono", monospace';
const DISPLAY = '"Archivo Variable", sans-serif';

/** Photo size in dots. 3:2 fits a group and keeps the strip a sane length. */
export function photoSize(paper: PaperWidth): { width: number; height: number } {
  const width = DOTS_PER_LINE[paper];
  return { width, height: (width * 2) / 3 };
}

/** Canvas text falls back silently if a font is not loaded yet, so force it. */
export async function loadStripFonts(eventName: string): Promise<void> {
  await Promise.all([
    document.fonts.load(`600 20px ${MONO}`),
    // The name may need the extended-Latin file as well as the basic one.
    document.fonts.load(`900 40px ${DISPLAY}`, `TOTAL Rp 0.${eventName.toUpperCase()}`),
  ]);
}

export interface StripPhoto {
  bitmap: MonoBitmap;
  pose: Bilingual;
}

/** Lay out the whole receipt and return it as printable dots. */
export function composeStrip(paper: PaperWidth, receipt: Receipt, photos: StripPhoto[]): MonoBitmap {
  const width = DOTS_PER_LINE[paper];
  // Plex Mono advances 0.6em, so these sizes land on whole dots (12 and 15).
  const size = paper === 58 ? 20 : 25;
  const advance = size * 0.6;
  const lineHeight = Math.round(size * 1.3);
  const cols = Math.floor((width - 16) / advance);
  const left = Math.floor((width - cols * advance) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 1600 + photos.reduce((n, p) => n + p.bitmap.height + 100, 0);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'middle';

  let y = 24;
  const text = (s: string, x = left) => {
    ctx.font = `600 ${size}px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(s, x, y + lineHeight / 2);
    y += lineHeight;
  };
  const centred = (s: string) => {
    for (const line of wrap(s, cols)) {
      text(line, Math.round((width - line.length * advance) / 2));
    }
  };
  const pair = (l: string, r: string) => columns(l, r, cols).forEach((line) => text(line));
  const rule = (char: string) => text(char.repeat(cols));
  const gap = (dots: number) => (y += dots);

  // Event name, as large as it can go without breaking a word.
  y += drawHeading(ctx, receipt.eventName, width - 24, y, paper === 58 ? 60 : 88);
  gap(12);
  centred('STRUK MUKA / FACE RECEIPT');
  gap(8);
  pair(receipt.date, `No. ${receipt.orderNumber}`);
  pair('Kasir/Cashier', receipt.cashier);
  gap(10);

  const placed: Array<{ bitmap: MonoBitmap; y: number }> = [];
  photos.forEach(({ bitmap, pose }, i) => {
    placed.push({ bitmap, y });
    y += bitmap.height;
    gap(4);
    pair(`${i + 1}. ${pose.id}`, '');
    text(`   ${pose.en}`.slice(0, cols));
    gap(10);
  });

  rule('=');
  for (const line of receipt.lines) {
    pair(`${line.qty}x ${line.id}`, rupiah(line.amount));
    wrap(line.en, cols - 3).forEach((s) => text(`   ${s}`));
  }
  pair(receipt.discount.id, rupiah(receipt.discount.amount));
  wrap(receipt.discount.en, cols - 3).forEach((s) => text(`   ${s}`));
  pair('Pajak gaya/Style tax 11%', rupiah(receipt.tax));
  rule('-');

  gap(6);
  const totalSize = Math.round(size * 1.9);
  ctx.font = `900 ${totalSize}px ${DISPLAY}`;
  ctx.fillText('TOTAL', left, y + totalSize / 2);
  ctx.textAlign = 'right';
  ctx.fillText(`Rp ${rupiah(receipt.total)}`, width - left, y + totalSize / 2);
  y += totalSize + 10;

  pair('Bayar', receipt.payment.id);
  pair('Paid with', receipt.payment.en);
  pair('Kembali', receipt.change.id);
  pair('Change', receipt.change.en);
  rule('=');
  gap(10);
  centred(receipt.footer.id);
  gap(6);
  centred(receipt.footer.en);
  gap(20);

  const { bars, width: barcodeWidth } = code39(receipt.orderNumber);
  const barcodeX = Math.floor((width - barcodeWidth) / 2);
  for (const [x, w] of bars) ctx.fillRect(barcodeX + x, y, w, 64);
  y += 70;
  centred(receipt.orderNumber);
  gap(8);
  centred('TERIMA KASIH / THANK YOU');
  gap(24);

  const height = Math.ceil(y);
  const { data: rgba } = ctx.getImageData(0, 0, width, height);
  const strip: MonoBitmap = { width, height, data: new Uint8Array(width * height) };
  // Hard threshold, no dithering: text must stay crisp.
  for (let i = 0; i < strip.data.length; i++) strip.data[i] = rgba[i * 4] < 140 ? 1 : 0;
  for (const p of placed) blit(strip, p.bitmap, 0, p.y);
  return strip;
}

function drawHeading(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  top: number,
  maxSize: number,
): number {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  let size = maxSize;
  let lines: string[] = [];
  for (; size > 14; size -= 2) {
    ctx.font = `900 ${size}px ${DISPLAY}`;
    lines = [];
    for (const word of words) {
      const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && ctx.measureText(joined).width <= maxWidth) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxWidth)) break;
  }
  ctx.textAlign = 'center';
  const lineHeight = Math.round(size * 0.98);
  lines.forEach((line, i) => {
    ctx.fillText(line, ctx.canvas.width / 2, top + lineHeight * (i + 0.5), maxWidth);
  });
  return lineHeight * lines.length;
}

/** Paint dots onto a canvas at 1 dot = 1 pixel. Blank dots are `paper` or transparent. */
export function paintBitmap(canvas: HTMLCanvasElement, bitmap: MonoBitmap, paper?: number): void {
  if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
  if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
  const image = new ImageData(bitmap.width, bitmap.height);
  const px = new Uint32Array(image.data.buffer);
  // Little-endian ABGR. Opaque black, and opaque white when paper is given.
  const blank = paper === undefined ? 0 : (0xff000000 | paper) >>> 0;
  for (let i = 0; i < px.length; i++) px[i] = bitmap.data[i] ? 0xff000000 : blank;
  canvas.getContext('2d')!.putImageData(image, 0, 0);
}

/** PNG at a whole-number zoom, so phones and chat apps do not blur the dots. */
export async function stripToPng(bitmap: MonoBitmap, zoom = 3): Promise<Blob> {
  const dots = document.createElement('canvas');
  paintBitmap(dots, bitmap, 0xffffff);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width * zoom;
  canvas.height = bitmap.height * zoom;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(dots, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
  );
}
