// The scale, the six tiers and the dare code.

export const TOP = 100000;
// [closest-within ratio, points, name, share symbol], farthest first. Index = tier 0..5.
export const TIERS = [
  [Infinity, 0, 'Total misread', '⬛'],
  [15, 15, 'Bad read', '🩶'],
  [5, 30, 'Fair read', '🩵'],
  [2.5, 50, 'Good read', '🟥'],
  [1.5, 75, 'Sharp read', '🟪'],
  [1.15, 100, 'Nailed it', '🟨'],
];
// A title for the whole six-game score. Only a perfect round earns Oracle.
const ROUND_TITLES = ['Out of Touch', 'Armchair Critic', 'In the Loop', 'Trendspotter', 'Tastemaker', 'Visionary', 'Oracle'];
export const roundTitle = score => ROUND_TITLES[Math.floor(score / 100)];

export const STOPS = [0, 1, 2, 3, 5, 7, 10, 15, 20, 25, 30, 40, 50, 60, 80];
for (let d = 100; d <= TOP; d *= 10) for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8]) if (d * m <= TOP) STOPS.push(Math.round(d * m));
export const num = n => n.toLocaleString();
// Place on the scale, 0 to 1, or past 1 for a count over the top. The first stretch is for under 10 reviews; above that every tenfold is the same distance.
const START = 0.12;
const DEC = Math.log10(TOP / 10) / 0.88;
export const height = v => (v < 10 ? (START * v) / 10 : START + Math.log10(v / 10) / DEC);
export const valueAt = h => (h < START ? (h / START) * 10 : 10 * 10 ** ((h - START) * DEC));
export const nearest = h => STOPS.reduce((a, b) => (Math.abs(height(b) - h) < Math.abs(height(a) - h) ? b : a));
const off = (a, b) => {
  a = Math.max(a, 10);
  b = Math.max(b, 10);
  return Math.max(a, b) / Math.min(a, b);
};
const CLOSE = 3;
// Exact matches change the celebration only. A slider stop is easier to
// land on, even when the player typed it in.
function celebration(count) {
  if (count < 10) return null;
  if (count < 100) return 'chime';
  return count >= 1000 && !STOPS.includes(count) ? 'freeze' : 'launch';
}
const exactNames = { chime: 'Spot on!', launch: 'Exactly right!', freeze: 'WTF.' };
export function outcome(guess, count) {
  const ratio = off(guess, count),
    d = guess - count,
    near = Math.abs(d) <= CLOSE,
    exact = d === 0,
    low = d < 0;
  const tier = near ? 5 : TIERS.findLastIndex(([max]) => ratio <= max + 1e-9),
    x = ratio < 10 ? num(+ratio.toFixed(1)) : num(Math.round(ratio)),
    side = low ? 'low' : 'high';
  const how = exact
    ? 'Exactly right, to the review.'
    : Math.min(guess, count) < 10 && Math.abs(d) > 9
      ? `${num(Math.abs(d))} reviews too ${side}.`
      : Math.abs(d) < 10
        ? `Only ${Math.abs(d)} review${Math.abs(d) === 1 ? '' : 's'} too ${side}.`
        : ratio <= 1.15
          ? `Within 15%, a touch ${side}.`
          : `${x} times too ${side}.`;
  const effect = exact ? celebration(count) : null;
  const jackpot = effect === 'launch' || effect === 'freeze';
  return { guess, count, ratio, tier, miss: tier < 2, low, exact, effect, jackpot, how, pts: TIERS[tier][1], name: exactNames[effect] ?? TIERS[tier][2] };
}
// A dare link holds the six forecasts, scrambled so they can't be read at a glance. No game names or counts.
// Each number takes up to 250,000, the slider's top when the first links went out. Changing that would break them.
const BITS = 117n;
const M = 1n << BITS;
const A = (0x5bd1e995c6a4a7935bd1e995n << 16n) | 0x9e37n;
const B = 0x1f83d9abfb41bd6bn;
const N = 250001n;
const INV = (() => {
  let x = 1n;
  for (let i = 0; i < 8; i++) x = (((x * (2n - A * x)) % M) + M) % M;
  return x;
})();
function packGuesses(g) {
  let n = 0n;
  for (const v of g) n = n * N + BigInt(v);
  return ((n * A + B) % M).toString(36);
}
// The sender's name, with everything but plain letters and digits escaped so chat apps keep the link whole.
const NAME = '(?:-((?:[A-Za-z0-9]|%[0-9A-F]{2}){1,300}))?';
const packName = name => name ? '-' + encodeURIComponent(name).replace(/[-_.!~*'()]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()) : '';
function unpackName(name = '') {
  try { return decodeURIComponent(name); } catch { return ''; }
}
export const encode = (day, g, name) => `dare-${day}-${packGuesses(g)}${packName(name)}`;
// A challenge can end with the sender's invite code, a group's after a g, or both. Some early links have both without the g.
function invites(codes) {
  const all = codes.split('~').slice(1), marked = all.find(c => c[0] === 'g');
  const [invite, unmarked] = all.filter(c => c !== marked).reverse();
  const group = marked?.slice(1) ?? unmarked;
  return { ...(invite && { invite }), ...(group && { group }) };
}
const DARE = new RegExp(`^#?dare-(\\d{1,4})-([a-z0-9]{1,24})${NAME}((?:~g?[a-f0-9]{32}){0,2})$`);
export function decode(hash) {
  const m = DARE.exec(hash);
  if (!m) return null;
  const guesses = unpackGuesses(m[2]);
  return guesses && { day: +m[1], name: unpackName(m[3]), guesses, ...invites(m[4]) };
}

// Free play has no day identifier. Carry the ordered Steam app IDs in the
// fragment so a challenge never depends on random draws or filter settings.
export const encodeFree = (apps, guesses, name) => `free1-${apps.join('.')}-${packGuesses(guesses)}${packName(name)}`;
const FREE = new RegExp(`^#?free1-([1-9]\\d{0,9}(?:\\.[1-9]\\d{0,9}){5})-([a-z0-9]{1,24})${NAME}((?:~g?[a-f0-9]{32}){0,2})$`);
export function decodeFree(hash) {
  const m = FREE.exec(hash);
  if (!m) return null;
  const apps = m[1].split('.');
  if (new Set(apps).size !== 6) return null;
  const guesses = unpackGuesses(m[2]);
  return guesses && { apps, ...(m[3] && { name: unpackName(m[3]) }), guesses, ...invites(m[4]) };
}

function unpackGuesses(code) {
  let n = 0n;
  for (const c of code) n = n * 36n + BigInt(parseInt(c, 36));
  if (n >= M) return null;
  n = ((((n - B) * INV) % M) + M) % M;
  if (n >= N ** 6n) return null;
  const g = [];
  for (let i = 0; i < 6; i++) {
    g.unshift(Number(n % N));
    n /= N;
  }
  return g;
}

// Innermost first. A tier includes every better score, even for tiny guesses.
export function scoreBands(guess) {
  const base = Math.max(10, guess);
  return TIERS.map(([factor, points], tier) => {
    const low = Math.ceil(base / factor - 1e-9);
    return {
      tier, points,
      low: low <= 10 ? 0 : Math.min(low, guess - CLOSE),
      high: Math.max(guess + CLOSE, Math.floor(base * factor + 1e-9)),
    };
  }).reverse();
}

// Both per-game tier counts and round probabilities use strictly lower
// scores. Reserve the 100th percentile for beating the entire distribution.
export function percentile(bins, index) {
  const total = bins?.reduce((sum, n) => sum + n, 0);
  if (!total) return null;
  const lower = bins.slice(0, index).reduce((sum, n) => sum + n, 0);
  if (!lower) return 0;
  if (lower === total) return 100;
  const share = 100 * lower / total;
  return share < 1 ? share : Math.min(99, Math.round(share));
}

export function comparisonText(bins, index, estimated = false) {
  const p = percentile(bins, index);
  if (p == null) return null;
  if (estimated) {
    if (p < 1) return 'Fewer than 1% of players scored lower';
    return `You outscored ${p}% of players`;
  }
  if (p === 0) return 'Everyone scored the same or higher';
  if (p < 1) return 'Fewer than 1% of players scored lower';
  return `You were closer than ${p}% of players`;
}

// Combine independent per-game score distributions in five-point bins.
// Normalize each game separately so popular games don't carry extra weight.
export function estimate(samples) {
  let totals = [1];
  for (const sample of samples) {
    const tiers = sample?.tiers;
    const n = tiers?.reduce((a, b) => a + b, 0);
    if (!n) return null;
    const next = Array(totals.length + 20).fill(0);
    for (const [i, mass] of totals.entries()) {
      tiers.forEach((count, t) => { next[i + TIERS[t][1] / 5] += mass * count / n; });
    }
    totals = next;
  }
  return totals;
}
