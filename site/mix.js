// Flops have under 50 reviews, hits 1,000 or more.
export const band = n => n < 50 ? 'flop' : n < 1000 ? 'middling' : 'hit';
// The mix changes from day to day, so nobody can work out the last game from the others. There's always at least one of each.
export const MIXES = [['hit', 'hit', 'middling', 'middling', 'flop', 'flop'], ['hit', 'hit', 'middling', 'middling', 'middling', 'flop'],
  ['hit', 'middling', 'middling', 'middling', 'flop', 'flop'], ['hit', 'middling', 'middling', 'flop', 'flop', 'flop'], ['hit', 'middling', 'middling', 'middling', 'middling', 'flop']];

// Save IDs oldest first. Moving repeats to the end keeps narrow filters rotating.
export function remember(free, apps = []) {
  const history = new Set(free?.seen);
  // Older saves kept first-seen order, but we still know their most recent six.
  for (const app of [...(free?.apps ?? []), ...apps]) {
    history.delete(app);
    history.add(app);
  }
  return [...history];
}

export function recency(free) {
  const history = remember(free);
  const ranks = new Map(history.map((app, i) => [app, i + 1]));
  return g => ranks.get(g.app) ?? 0;
}

// Draw from the preferred pool most of the time, within the same age and review band.
function bucket(games, preferred, random) {
  const priority = [], rest = [];
  for (const g of games) (preferred?.has(g.app) ? priority : rest).push(g);
  return () => priority.length && (!rest.length || random() < 0.85) ? priority.pop() : rest.pop();
}

// Chooses which games of a big catalog go to pickSix. Taking all of them would deal the same extremes every time.
// The input is shuffled. A third of each band is older when there is any, like the Daily, so release dates aren't a clue.
export function sample(games, mix, isOlder, random = Math.random, preferred) {
  const picks = [];
  for (const kind of new Set(mix)) {
    const of = games.filter(g => band(g.n) === kind);
    const older = bucket(of.filter(isOlder), preferred, random);
    const newer = bucket(of.filter(g => !isOlder(g)), preferred, random);
    for (let left = Math.min(of.length, 2 * mix.filter(k => k === kind).length); left > 0; left--) {
      const [first, second] = random() < 1 / 3 ? [older, newer] : [newer, older];
      picks.push(first() ?? second());
    }
  }
  // When a band is short, pickSix needs other games to fill its slots.
  const chosen = new Set(picks);
  for (const g of games) {
    if (chosen.size >= 12) break;
    chosen.add(g);
  }
  return [...chosen];
}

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
