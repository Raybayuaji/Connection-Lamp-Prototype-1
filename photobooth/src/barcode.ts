// Code 39: nine elements per character, bar first, w = wide, n = narrow.
const PATTERNS: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  '*': 'nwnnwnwnn',
};

/** A scannable Code 39 barcode for a digit string, as [x, width] bars in dots. */
export function code39(digits: string, narrow = 3, wide = 7) {
  const bars: Array<[number, number]> = [];
  let x = 0;
  for (const char of `*${digits}*`) {
    const pattern = PATTERNS[char];
    if (!pattern) throw new RangeError(`Code 39 here only supports digits, got "${char}"`);
    [...pattern].forEach((c, i) => {
      const w = c === 'w' ? wide : narrow;
      if (i % 2 === 0) bars.push([x, w]);
      x += w;
    });
    x += narrow;
  }
  return { bars, width: x - narrow };
}
