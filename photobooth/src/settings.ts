import { DITHER_MODES, type DitherMode } from './dither.ts';
import type { PaperWidth } from './printer/types.ts';

export interface Settings {
  eventName: string;
  dither: DitherMode;
  /** 1 = neutral. */
  contrast: number;
  paper: PaperWidth;
  /** Seconds without input before the booth goes back to the attract screen. */
  idleSeconds: number;
  /** Go fullscreen (again) whenever a guest starts a session. */
  kiosk: boolean;
}

export const DEFAULTS: Readonly<Settings> = {
  eventName: 'Pesta Tanpa Nama',
  dither: 'atkinson',
  contrast: 1,
  paper: 58,
  idleSeconds: 30,
  kiosk: false,
};

const SETTINGS_KEY = 'struk-muka.settings';
const ORDER_KEY = 'struk-muka.order';

const inRange = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** Turn anything (old versions, hand-edited storage) into valid settings. */
export function sanitize(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const name = typeof r.eventName === 'string' ? r.eventName.trim().slice(0, 40) : '';
  return {
    eventName: name || DEFAULTS.eventName,
    dither: DITHER_MODES.find((m) => m === r.dither) ?? DEFAULTS.dither,
    contrast: inRange(r.contrast, 0.5, 2, DEFAULTS.contrast),
    paper: r.paper === 80 || r.paper === 58 ? r.paper : DEFAULTS.paper,
    idleSeconds: inRange(r.idleSeconds, 5, 300, DEFAULTS.idleSeconds),
    kiosk: typeof r.kiosk === 'boolean' ? r.kiosk : DEFAULTS.kiosk,
  };
}

// Storage can throw (private mode, blocked cookies). The booth must still run.
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* settings just will not survive a reload */
  }
}

export const loadSettings = (): Settings => sanitize(read(SETTINGS_KEY));
export const saveSettings = (s: Settings): void => write(SETTINGS_KEY, s);

let order = 0;
/** 1, 2, 3... surviving reloads, wrapping before the barcode outgrows the paper. */
export function nextOrderNumber(): number {
  const stored = read(ORDER_KEY);
  const last = Math.max(order, typeof stored === 'number' && stored > 0 ? Math.floor(stored) : 0);
  order = last >= 999_999 ? 1 : last + 1;
  write(ORDER_KEY, order);
  return order;
}
