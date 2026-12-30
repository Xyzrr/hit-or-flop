import { play } from './state.js';

// Real reviews per week or month, from Steam. They can be a few off our count, so they're scaled to end on the exact number.
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const historyOf = id => {
  const H = play.facts[id]?.history;
  if (!H || !H.up?.length) return null;
  const n = H.up.map((x, i) => x + (H.down[i] || 0)),
    sum = n.reduce((a, b) => a + b, 0);
  return sum ? { ...H, n, sum } : null;
};

// Show the opening period when available, then the total. Steam's history starts when the game could first be played:
// on release day or a day or two after, or earlier when it began in early access.
export function beats(g, count) {
  const H = historyOf(g.id),
    one = [{ label: 'Now', from: 0, to: count }],
    out = Date.parse(g.out + ' UTC');
  if (count === 0 || !H || isNaN(out)) return one;
  const d = Math.round((Date.parse(H.from) - out) / 864e5),
    month = H.by === 'month',
    f = new Date(H.from),
    o = new Date(out),
    same = f.getUTCFullYear() === o.getUTCFullYear() && f.getUTCMonth() === o.getUTCMonth(),
    early = month ? !same && d < 0 : d < -1;
  if (!early && (month ? !same : d > 2 && d < 7)) return one; // the first period isn't the first week, so don't call it that
  const none = !month && d >= 7,
    n = none ? 0 : H.n[0],
    to = Math.round((n / H.sum) * count),
    label =
      month && !early && o.getUTCDate() > 3
        ? `${MONTHS[f.getUTCMonth()]} ${f.getUTCFullYear()}`
        : `First ${H.by}${early ? ' of early access' : ''}`;
  return [
    { label, from: 0, to },
    { label: 'Now', from: to, to: count },
  ];
}
