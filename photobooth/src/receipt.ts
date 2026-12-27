import {
  CASHIERS,
  CHANGE,
  DISCOUNTS,
  FOOTERS,
  PAYMENTS,
  PRODUCTS,
  RETAKE_ITEM,
  type Bilingual,
} from './content.ts';

/** Returns a float in [0, 1), like Math.random. */
export type Rng = () => number;

export interface ReceiptLine extends Bilingual {
  qty: number;
  /** qty x unit price. */
  amount: number;
}

export interface Receipt {
  eventName: string;
  date: string;
  orderNumber: string;
  cashier: string;
  lines: ReceiptLine[];
  discount: Bilingual & { amount: number };
  tax: number;
  total: number;
  payment: Bilingual;
  change: Bilingual;
  footer: Bilingual;
}

const TAX_RATE = 0.11;

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** `count` distinct entries in random order. */
export function sample<T>(list: readonly T[], count: number, rng: Rng): T[] {
  const pool = [...list];
  const out: T[] = [];
  while (out.length < count && pool.length > 0) {
    out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  return out;
}

export function makeReceipt(opts: {
  eventName: string;
  orderNumber: number;
  retakes: number;
  now: Date;
  rng?: Rng;
}): Receipt {
  const rng = opts.rng ?? Math.random;
  const lines: ReceiptLine[] = sample(PRODUCTS, 5, rng).map(({ id, en, price }) => {
    const qty = rng() < 0.7 ? 1 : 2 + Math.floor(rng() * 2);
    return { id, en, qty, amount: qty * price };
  });
  if (opts.retakes > 0) {
    const { id, en, price } = RETAKE_ITEM;
    lines.push({ id, en, qty: opts.retakes, amount: opts.retakes * price });
  }
  const subtotal = lines.reduce((n, l) => n + l.amount, 0);
  const discount = -Math.round((subtotal * (0.05 + rng() * 0.15)) / 100) * 100;
  const tax = Math.round((subtotal + discount) * TAX_RATE);
  return {
    eventName: opts.eventName,
    date: formatDate(opts.now),
    orderNumber: String(opts.orderNumber).padStart(4, '0'),
    cashier: pick(CASHIERS, rng),
    lines,
    discount: { ...pick(DISCOUNTS, rng), amount: discount },
    tax,
    total: subtotal + discount + tax,
    payment: pick(PAYMENTS, rng),
    change: pick(CHANGE, rng),
    footer: pick(FOOTERS, rng),
  };
}

export function formatDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 12500 -> "12.500", the Indonesian way. */
export function rupiah(n: number): string {
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return n < 0 ? `-${digits}` : digits;
}

/** Greedy word wrap; words longer than a line are split. */
export function wrap(text: string, cols: number): string[] {
  const out: string[] = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > cols) {
      if (line) out.push(line);
      line = '';
      out.push(word.slice(0, cols));
      word = word.slice(cols);
    }
    if (!word) continue;
    if (!line) line = word;
    else if (line.length + 1 + word.length <= cols) line += ` ${word}`;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  return out;
}

/** Left text and right text on one line, or on two if they would collide. */
export function columns(left: string, right: string, cols: number): string[] {
  if (left.length + 1 + right.length <= cols) {
    return [left + ' '.repeat(cols - left.length - right.length) + right];
  }
  return [...wrap(left, cols), right.padStart(cols)];
}
