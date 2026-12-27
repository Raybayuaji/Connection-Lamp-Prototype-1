import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './style.css';
import { inkDensity, type MonoBitmap } from './bitmap.ts';
import { Camera, CameraError, type CameraProblem } from './camera.ts';
import { POSES } from './content.ts';
import { dither, type GrayImage } from './dither.ts';
import { drawMascot } from './mascot.ts';
import { Preview } from './preview.ts';
import { DEFAULT_CUT, encodeEscPos } from './printer/escpos.ts';
import { MockPrinter } from './printer/mock.ts';
import type { Printer } from './printer/types.ts';
import { makeReceipt, sample } from './receipt.ts';
import { loadSettings, nextOrderNumber, sanitize, saveSettings, type Settings } from './settings.ts';
import { sleep } from './sleep.ts';
import { Sound } from './sound.ts';
import {
  composeStrip,
  loadStripFonts,
  paintBitmap,
  photoSize,
  stripToPng,
  type StripPhoto,
} from './strip.ts';
import { applyTone, measureLevels } from './tone.ts';

const SHOTS = 4;
const COUNT_FROM = 3;
const COUNT_MS = 900;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Screen = 'attract' | 'capture' | 'print' | 'error';
const SCREENS: Screen[] = ['attract', 'capture', 'print', 'error'];

let settings: Settings = loadSettings();
const camera = new Camera($<HTMLVideoElement>('video'));
const preview = new Preview(camera, () => settings);
const sound = new Sound();
// The only line to change when a hardware printer exists. See docs/PRINTING.md.
const printer: Printer = new MockPrinter();

let screen: Screen = 'attract';
let session: AbortController | null = null;
let strip: { bitmap: MonoBitmap; orderNumber: string } | null = null;
let retakes = 0;
let lastActivity = performance.now();

// ---------------------------------------------------------------- screens

function show(next: Screen): void {
  screen = next;
  for (const s of SCREENS) $(s).hidden = s !== next;
  $('starting').hidden = true;
  preview.show(
    next === 'attract'
      ? $<HTMLCanvasElement>('attract-preview')
      : next === 'capture'
        ? $<HTMLCanvasElement>('capture-preview')
        : null,
  );
  lastActivity = performance.now();
}

/** Back to the start, forgetting the guest's photos. */
function reset(): void {
  session?.abort();
  session = null;
  strip = null;
  retakes = 0;
  $<HTMLCanvasElement>('strip').width = 0;
  $('thumbs').replaceChildren();
  document.querySelectorAll('[data-event-name]').forEach((el) => (el.textContent = settings.eventName));
  show('attract');
}

/** Run one cancellable session; starting another cancels the previous. */
function run(task: (signal: AbortSignal) => Promise<void>): void {
  session?.abort();
  const ctl = new AbortController();
  session = ctl;
  task(ctl.signal).catch((err: unknown) => {
    if (ctl.signal.aborted) return;
    console.error(err);
    session = null;
    showProblem(err instanceof CameraError ? err.problem : 'unknown');
  });
}

// ---------------------------------------------------------------- session

function start(): void {
  if (screen === 'attract' && !$('starting').hidden) return; // already waiting for permission
  // Both of these only work directly inside a tap or key press.
  sound.unlock();
  if (settings.kiosk) enterFullscreen();
  run(async (signal) => {
    if (!camera.live) {
      show('attract');
      $('starting').hidden = false;
      await camera.start();
      signal.throwIfAborted();
    }
    const photos = await takePhotos(signal);
    await printStrip(photos, signal);
  });
}

function develop(gray: GrayImage): MonoBitmap {
  return dither(applyTone(gray, measureLevels(gray), settings.contrast), settings.dither);
}

async function takePhotos(signal: AbortSignal): Promise<StripPhoto[]> {
  const photos: StripPhoto[] = [];
  const { width, height } = photoSize(settings.paper);
  const thumbs = Array.from({ length: SHOTS }, () => document.createElement('li'));
  $('thumbs').replaceChildren(...thumbs);
  $('count').textContent = '';
  show('capture');

  for (const [i, pose] of sample(POSES, SHOTS, Math.random).entries()) {
    thumbs[i].className = 'now';
    $('pose-id').textContent = pose.id;
    $('pose-en').textContent = pose.en;
    await sleep(i === 0 ? 1200 : 500, signal); // time to read the pose
    for (let n = COUNT_FROM; n > 0; n--) {
      $('count').textContent = String(n);
      restartAnimation($('count'), 'pop');
      sound.countdown(n);
      await sleep(COUNT_MS, signal);
    }
    // Not mirrored, unlike the preview: signs and shirts read the right way.
    const bitmap = develop(camera.grab(width, height));
    sound.shutter();
    restartAnimation($('flash'), 'fire');
    $('count').textContent = '';
    photos.push({ bitmap, pose });

    const thumb = document.createElement('canvas');
    paintBitmap(thumb, bitmap);
    thumbs[i].replaceChildren(thumb);
    thumbs[i].className = 'shot';
    await sleep(600, signal);
  }
  return photos;
}

async function printStrip(photos: StripPhoto[], signal: AbortSignal): Promise<void> {
  await loadStripFonts(settings.eventName);
  signal.throwIfAborted();
  const { paper } = settings;
  const receipt = makeReceipt({
    eventName: settings.eventName,
    orderNumber: nextOrderNumber(),
    retakes,
    now: new Date(),
  });
  const bitmap = composeStrip(paper, receipt, photos);
  strip = { bitmap, orderNumber: receipt.orderNumber };

  const feed = $('feed');
  const sheet = $('paper');
  feed.className = '';
  $('model').textContent = `STRUK MUKA TP-${paper}`;
  $('printing').hidden = false;
  $('actions').hidden = true;
  $('idle-note').textContent = '';
  $('print').classList.add('busy');
  sheet.style.transform = 'translateY(200vh)';
  paintBitmap($<HTMLCanvasElement>('strip'), bitmap);
  show('print');
  sizeStrip(false);

  // Paper leaves the slot upwards, header first, like the real thing.
  const total = sheet.offsetHeight;
  let printed = 0;
  await printer.print(
    { bitmap, paper },
    {
      signal,
      onProgress(rows, totalRows) {
        sheet.style.transform = `translateY(${feed.clientHeight - (rows / totalRows) * total}px)`;
        sound.printStep(inkDensity(bitmap, printed, rows));
        printed = rows;
      },
    },
  );
  await sleep(350, signal);
  sound.tear();
  sound.done();

  $('print').classList.remove('busy');
  sheet.style.transform = '';
  feed.className = 'loose';
  feed.scrollTop = feed.scrollHeight;
  feed.scrollTo({ top: 0, behavior: 'smooth' });
  $('printing').hidden = true;
  $('actions').hidden = false;
  setSaveLabel(false);
  lastActivity = performance.now();
  $('save').focus({ preventScroll: true });
}

/** Whole-number dot size at reading zoom, or shrink to fit for a phone snapshot. */
function sizeStrip(whole: boolean): void {
  const canvas = $<HTMLCanvasElement>('strip');
  const feed = $('feed');
  const sheet = $('paper');
  const dpr = window.devicePixelRatio || 1;
  // Unprinted edge: 5 mm on 58 mm paper, 4 mm on 80 mm. 8 dots per mm.
  const margin = canvas.width === 384 ? 40 : 32;
  let scale: number;
  if (whole) {
    scale = (feed.clientHeight - 64) / canvas.height;
  } else {
    const fit = Math.min(feed.clientWidth - 16, 660) / (canvas.width + margin * 2);
    scale = fit * dpr >= 1 ? Math.floor(fit * dpr) / dpr : fit;
  }
  canvas.style.width = `${canvas.width * scale}px`;
  canvas.style.height = `${canvas.height * scale}px`;
  canvas.style.imageRendering = whole ? 'auto' : '';
  sheet.style.setProperty('--margin', `${margin * scale}px`);
  $('zoom').textContent = whole ? 'Perbesar / Zoom in' : 'Lihat utuh / See whole strip';
  $('zoom').dataset.whole = String(whole);
}

const isReview = () => screen === 'print' && !$('actions').hidden;

function setSaveLabel(saved: boolean): void {
  $('save').innerHTML = saved
    ? 'Tersimpan <span lang="en">Saved on this device</span>'
    : 'Simpan <span lang="en">Save PNG</span>';
}

async function save(): Promise<void> {
  if (!strip) return;
  const { bitmap, orderNumber } = strip;
  try {
    download(await stripToPng(bitmap), `struk-muka-${orderNumber}.png`);
    setSaveLabel(true);
  } catch (err) {
    console.error(err);
    $('save').innerHTML = 'Gagal, coba lagi <span lang="en">Failed, try again</span>';
  }
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function restartAnimation(el: HTMLElement, className: string): void {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

// ---------------------------------------------------------------- problems

const PROBLEMS: Record<CameraProblem, { id: [string, string]; en: [string, string] }> = {
  denied: {
    id: [
      'Kameranya diblokir',
      '1. Kalau layar penuh, tekan Esc dulu.\n2. Klik ikon kamera atau gembok di kolom alamat.\n3. Ubah Kamera menjadi Izinkan, lalu coba lagi.\nDi tablet: Setelan > browser > Kamera.',
    ],
    en: [
      'Camera access is blocked',
      '1. If the page is fullscreen, press Esc first.\n2. Click the camera or lock icon in the address bar.\n3. Set Camera to Allow, then try again.\nOn a tablet: Settings > your browser > Camera.',
    ],
  },
  missing: {
    id: ['Kameranya tidak ketemu', 'Colokkan webcam, lalu coba lagi.'],
    en: ['No camera found', 'Plug in a webcam, then try again.'],
  },
  busy: {
    id: ['Kamera dipakai aplikasi lain', 'Tutup Zoom, Meet, atau aplikasi kamera lain, lalu coba lagi.'],
    en: ['Another app is using the camera', 'Close Zoom, Meet or any other camera app, then try again.'],
  },
  insecure: {
    id: [
      'Alamat ini tidak aman untuk kamera',
      'Browser hanya mengizinkan kamera di https:// atau localhost. Buka lewat https://.',
    ],
    en: [
      'This address cannot use the camera',
      'Browsers only allow cameras on https:// or localhost. Open the booth over https://.',
    ],
  },
  lost: {
    id: ['Kameranya terputus', 'Cek kabel webcam, lalu coba lagi.'],
    en: ['The camera was disconnected', 'Check the webcam cable, then try again.'],
  },
  unknown: {
    id: ['Ada yang error', 'Coba lagi. Kalau masih gagal, muat ulang halaman ini.'],
    en: ['Something broke', 'Try again. If it keeps failing, reload this page.'],
  },
};

function showProblem(problem: CameraProblem): void {
  const { id, en } = PROBLEMS[problem];
  $('error-title-id').textContent = id[0];
  $('error-body-id').textContent = id[1];
  $('error-title-en').textContent = en[0];
  $('error-body-en').textContent = en[1];
  show('error');
  $('retry').focus();
}

// ---------------------------------------------------------------- settings panel

const form = $<HTMLFormElement>('settings-form');
const settingsOpen = () => !$('settings').hidden;

function openSettings(): void {
  if (screen !== 'attract' || settingsOpen()) return;
  for (const [key, value] of Object.entries(settings)) {
    const input = form.elements.namedItem(key);
    if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = Boolean(value);
    else (input as HTMLInputElement | RadioNodeList).value = String(value);
  }
  showContrast();
  $('settings').hidden = false;
  lastActivity = performance.now();
  // Tuning contrast blind is pointless, so get the live picture going.
  $('settings-camera').textContent = '';
  camera.start().catch((err: CameraError) => {
    $('settings-camera').textContent = `${PROBLEMS[err.problem].en.join('.\n')}`;
  });
}

function closeSettings(): void {
  $('settings').hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
  reset();
}

function showContrast(): void {
  (form.elements.namedItem('contrastOut') as HTMLOutputElement).value =
    `${Math.round(settings.contrast * 100)}%`;
}

form.addEventListener('input', () => {
  const data = new FormData(form);
  settings = sanitize({
    eventName: data.get('eventName'),
    dither: data.get('dither'),
    contrast: Number(data.get('contrast')),
    paper: Number(data.get('paper')),
    idleSeconds: Number(data.get('idleSeconds')) || settings.idleSeconds,
    kiosk: data.has('kiosk'),
  });
  saveSettings(settings);
  showContrast();
  document.querySelectorAll('[data-event-name]').forEach((el) => (el.textContent = settings.eventName));
});
(form.elements.namedItem('kiosk') as HTMLInputElement).addEventListener('change', (e) => {
  if ((e.target as HTMLInputElement).checked) enterFullscreen();
  else if (document.fullscreenElement) void document.exitFullscreen();
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  closeSettings();
});

/** A job for a real printer, made of mascots rather than anyone's face. */
$('test-strip').addEventListener('click', async () => {
  await loadStripFonts(settings.eventName);
  const { width, height } = photoSize(settings.paper);
  const photos = POSES.slice(0, SHOTS).map((pose, i) => ({
    pose,
    bitmap: develop(drawMascot(width, height, i * 1.3 + 0.5)),
  }));
  const receipt = makeReceipt({
    eventName: settings.eventName,
    orderNumber: 0,
    retakes: 0,
    now: new Date(),
  });
  const bytes = encodeEscPos(composeStrip(settings.paper, receipt, photos), {
    cut: DEFAULT_CUT[settings.paper],
  });
  download(new Blob([bytes as BlobPart]), `struk-muka-test-${settings.paper}mm.bin`);
});

// ---------------------------------------------------------------- kiosk

function enterFullscreen(): void {
  if (document.fullscreenElement) return;
  // Missing on iPhone; there, "Add to Home Screen" does the same job.
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}

async function keepAwake(): Promise<void> {
  if (document.visibilityState !== 'visible') return;
  try {
    await navigator.wakeLock?.request('screen');
  } catch {
    /* low battery or unsupported: the OS sleep setting decides */
  }
}
document.addEventListener('visibilitychange', () => void keepAwake());
void keepAwake();

document.addEventListener('contextmenu', (e) => e.preventDefault());

let cursorTimer = 0;
document.addEventListener('pointermove', () => {
  document.body.classList.remove('no-cursor');
  clearTimeout(cursorTimer);
  cursorTimer = window.setTimeout(() => document.body.classList.add('no-cursor'), 3000);
});

// ---------------------------------------------------------------- input

let holdTimer = 0;
$('corner').addEventListener('pointerdown', () => {
  holdTimer = window.setTimeout(openSettings, 1500);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  $('corner').addEventListener(type, () => clearTimeout(holdTimer));
}

$('attract').addEventListener('click', () => {
  if (!settingsOpen()) start();
});
$('retry').addEventListener('click', start);
$('save').addEventListener('click', () => void save());
$('retake').addEventListener('click', () => {
  retakes++;
  start();
});
$('finish').addEventListener('click', reset);
$('zoom').addEventListener('click', () => sizeStrip($('zoom').dataset.whole !== 'true'));
window.addEventListener('resize', () => {
  if (isReview()) sizeStrip($('zoom').dataset.whole === 'true');
});

document.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') {
    if (settingsOpen()) closeSettings();
    else reset();
    return;
  }
  if (settingsOpen()) return;
  if (e.shiftKey && e.code === 'KeyS') {
    e.preventDefault();
    openSettings();
  } else if (screen === 'attract' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault(); // or a focused start button would fire a second time
    start();
  } else if (isReview() && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
    e.preventDefault();
    $('feed').scrollBy({ top: e.code === 'ArrowDown' ? 300 : -300, behavior: 'smooth' });
  }
});

// ---------------------------------------------------------------- idle reset

for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove', 'input']) {
  document.addEventListener(type, () => (lastActivity = performance.now()), { passive: true });
}
setInterval(() => {
  if (!settingsOpen() && !isReview() && screen !== 'error') return;
  const left = settings.idleSeconds - (performance.now() - lastActivity) / 1000;
  if (left <= 0) {
    if (settingsOpen()) closeSettings();
    else reset();
  } else if (isReview()) {
    const n = Math.ceil(left);
    $('idle-note').textContent =
      left <= 10 ? `Giliran berikutnya dalam ${n} detik. Next guest in ${n}.` : '';
  }
}, 250);

// ---------------------------------------------------------------- boot

reset();
void loadStripFonts(settings.eventName);

// Only touch the camera unprompted if this browser has already said yes.
void (async () => {
  try {
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    const wake = () => {
      if (status.state !== 'granted') return;
      if (screen === 'error') reset();
      camera.start().catch(() => {}); // a tap will surface any problem
    };
    status.addEventListener('change', wake);
    wake();
  } catch {
    /* permission query unsupported: ask on the first tap */
  }
})();
