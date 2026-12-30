// Follow browser preferences for display only. Keep guesses, USD prices and Steam dates
// in their original units for scoring, sharing and history.
const dollars = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export const usd = dollars.format;

export function releaseDate(out) {
  // Steam also lists partial dates and text like "Coming soon".
  if (!/^[A-Z][a-z]{2,8} \d{1,2}, \d{4}$/.test(out)) return out;
  const time = Date.parse(out + ' UTC');
  return Number.isFinite(time) ? dates.format(time) : out;
}

// Accept the keyboard's local digits, including pasted, grouped counts.
const digits = new Map();
for (const zero of ['0', '٠', '۰', '０', (0).toLocaleString()]) {
  for (let i = 0; i < 10; i++) digits.set(String.fromCodePoint(zero.codePointAt(0) + i), String(i));
}
export const forecastDigits = text => Array.from(text, c => digits.get(c) ?? '').join('');
