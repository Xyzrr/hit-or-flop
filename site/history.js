// Real reviews per week or month, from Steam. They can be a few off our count, so they're scaled to end on the exact number.
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const historyOf = game => {
  const H = game.facts?.history;
  if (!H || !['week', 'month'].includes(H.by) || !Number.isFinite(Date.parse(H.from))) return null;
  const valid = values => Array.isArray(values) && values.every(n => Number.isSafeInteger(n) && n >= 0);
  if (!valid(H.up) || !valid(H.down) || H.up.length !== H.down.length) return null;
  const n = H.up.map((x, i) => x + (H.down[i] || 0)),
    sum = n.reduce((a, b) => a + b, 0);
  return sum ? { ...H, n, sum } : null;
};

export function periodDate(history, index) {
  const date = new Date(history.from);
  if (history.by === 'week') date.setUTCDate(date.getUTCDate() + 7 * index);
  else date.setUTCMonth(date.getUTCMonth() + index);
  return date;
}

export function recentReviews(history, count) {
  if (!history || count < 10) return null;
  // The last bucket is still in progress at the time of the snapshot.
  const weeks = history.by === 'week', end = history.n.length - 1, start = end - (weeks ? 4 : 1);
  if (start < 0) return null;
  const sum = values => values.slice(start, end).reduce((a, b) => a + b, 0);
  const n = sum(history.n);
  if (n < 10 || n > count) return null;
  const pct = Math.floor(100 * sum(history.up) / n);
  const last = periodDate(history, end);
  last.setUTCDate(last.getUTCDate() - 1);
  const first = periodDate(history, start);
  return { n, pct, from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

// Only infer a first-week share if the weekly series begins on release day.
export function firstWeekShare(game, history) {
  if (game.facts?.week != null) return game.facts.week;
  if (history?.by !== 'week' || !game.out) return null;
  const release = Date.parse(game.out + ' UTC');
  if (!Number.isFinite(release) || history.from !== new Date(release).toISOString().slice(0, 10)) return null;
  return Math.round(100 * history.n[0] / history.sum);
}

// Show the opening period when available, then the total. Steam's history starts when the game could first be played:
// on release day or a day or two after, or earlier when it began in early access.
export function beats(g, count) {
  const H = historyOf(g),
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
