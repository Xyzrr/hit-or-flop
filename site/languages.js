// Share the legend, order and colors between the review chart and the parade.
const colors = ['#4569b0', '#e49c30', '#d35850', '#829339'];
export function languageGroups(langs = [], count = 0) {
  const rows = [...langs].sort((a, b) => (a.name === 'Other') - (b.name === 'Other') || b.share - a.share);
  if (rows.length > 4) {
    const rest = rows.splice(3);
    rows.push({ name: 'Other', share: rest.reduce((sum, x) => sum + x.share, 0) });
  }
  const sum = rows.reduce((s, r) => s + r.share, 0);
  let end = 0, share = 0;
  return rows.map((row, i) => {
    const start = end;
    share += row.share;
    end = Math.round(count * share / sum);
    return { ...row, start, end, color: row.name === 'Other' ? '#908b94' : colors[i] };
  });
}

// The two waves share the lifetime legend, but each has its own leaders and
// proportions. Keep the game's frozen head counts even if Steam has moved on.
export function arrivalGroups(facts = {}, steps) {
  const { langs, languageTotal, history, languageWindow: window } = facts;
  if (!languageTotal || !langs?.length) return [];
  const [opening, later] = steps;
  if (!later || !opening.to) return languageGroups(langs, steps.at(-1).to);
  if (!window || window.by !== history?.by || window.from !== history.from) return [];

  const legend = languageGroups(langs);
  const first = new Map(legend.map(row => [row.name, 0]));
  for (const { name, count } of window.first) {
    const key = first.has(name) ? name : 'Other';
    if (!first.has(key) || !Number.isSafeInteger(count) || count < 0) return [];
    first.set(key, first.get(key) + count);
  }
  const groups = [];
  for (const step of steps) {
    const sizes = legend.map(({ name, share }) => {
      const early = first.get(name);
      return step === opening ? early : Math.round(languageTotal * share / 100) - early;
    });
    const total = sizes.reduce((a, b) => a + b, 0);
    if (sizes.some(n => n < 0) || (!total && step.to > step.from)) return [];
    if (step.to === step.from) continue;
    let start = step.from, sum = 0;
    legend.forEach((row, i) => {
      sum += sizes[i];
      const end = step.from + Math.round((step.to - step.from) * sum / total);
      if (end > start) groups.push({ ...row, lane: i, share: 100 * sizes[i] / total, start, end });
      start = end;
    });
  }
  return groups;
}
