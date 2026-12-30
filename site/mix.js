// Flops have under 50 reviews, hits 1,000 or more.
export const band = n => n < 50 ? 'flop' : n < 1000 ? 'middling' : 'hit';
// The mix changes from day to day, so nobody can work out the last game from the others. There's always at least one of each.
export const MIXES = [['hit', 'hit', 'middling', 'middling', 'flop', 'flop'], ['hit', 'hit', 'middling', 'middling', 'middling', 'flop'],
  ['hit', 'middling', 'middling', 'middling', 'flop', 'flop'], ['hit', 'middling', 'middling', 'flop', 'flop', 'flop'], ['hit', 'middling', 'middling', 'middling', 'middling', 'flop']];

// The input is shuffled. Within each band, spread picks along the same logarithmic scale as the forecast.
export function pickSix(pool, mix) {
  const remaining = [...pool], picks = [];
  const distance = g => Math.min(...picks.map(p =>
    Math.abs(Math.log10(Math.max(10, p.n)) - Math.log10(Math.max(10, g.n)))));
  function take(kind) {
    const eligible = remaining.filter(g => !kind || band(g.n) === kind);
    if (!eligible.length) return;
    // If hits are scarce, anchor the round at the top of the available range.
    const score = !picks.length && kind !== 'hit' ? g => g.n : distance;
    const best = eligible.reduce((a, b) => score(b) > score(a) ? b : a);
    picks.push(best);
    remaining.splice(remaining.indexOf(best), 1);
  }
  for (const kind of mix) take(kind);
  // If a band is missing, fill its slots from the widest remaining gaps.
  while (picks.length < 6 && remaining.length) take();
  return picks;
}
