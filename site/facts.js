import { $, el } from './dom.js';
import { firstWeekShare, MONTHS, periodDate } from './history.js';
import { languageGroups } from './languages.js';
import { num } from './rules.js';

// Shared by the live result and the six-game recap.
export function showFacts(game, history, target = $) {
  showStats(game, history, target('stats'));
  showLanguages(game.facts ?? {}, target('languages'));
  showHistory(history, target('past'));
}

function showLanguages({ langs, languageSample, languageTotal }, chart) {
  chart.replaceChildren();
  if (!langs?.length) return;
  const title = el('div', 'ends');
  title.append(el('b', '', 'Review languages'));
  if (languageTotal) title.append(el('span', '', 'Lifetime'));
  else if (languageSample) title.append(el('span', '', languageSample === 1 ? 'Latest review' : `Latest ${languageSample} reviews`));
  chart.append(title);

  const rows = languageGroups(langs);
  const bar = el('div', 'language-bar'), key = el('div', 'language-key');
  bar.ariaHidden = 'true';
  chart.append(bar, key);
  // Round the boundaries so the displayed percentages add up to 100.
  let total = 0;
  for (const { name, share, color } of rows) {
    const percent = Math.round(total + share) - Math.round(total);
    total += share;
    const segment = el('i'), swatch = el('i'), row = el('div', 'language');
    segment.style.background = swatch.style.background = color;
    segment.style.flexGrow = share;
    segment.title = name + ' ' + percent + '%';
    bar.append(segment);
    row.append(swatch, el('span', '', name), el('b', '', percent + '%'));
    key.append(row);
  }
}

function short(value) {
  const rounded = n => num(Number(n.toPrecision(2)));
  if (value >= 1e6) return rounded(value / 1e6) + 'M';
  if (value >= 1e3) return rounded(value / 1e3) + 'k';
  return rounded(value);
}

const range = (low, high, unit = '') => `~${unit}${short(low)}–${unit}${short(high)}`;

// Estimate 30–50 sales per review at 60% of full price, before Steam's cut.
function showStats(game, history, container) {
  const { count, priceUSD } = game;
  const { play, now, playSample, playersAt } = game.facts ?? {};
  const week = firstWeekShare(game, history);
  const estimates = [], activity = [];
  if (count) {
    estimates.push([range(count * 30, count * 50), 'copies sold']);
    if (priceUSD) estimates.push([range(count * 18 * priceUSD, count * 30 * priceUSD, '$'), 'revenue']);
  }
  if (week != null) activity.push([week + '%', 'in week one']);
  if (play != null && playSample >= 3) activity.push([play < 1 ? Math.round(play * 60) + ' min' : play + ' hrs', 'median playtime · ' + playSample + ' reviewers']);
  const age = Date.now() - playersAt;
  if (now != null && age >= 0 && age < 36 * 3600000) {
    const when = age < 60000 ? 'just now' : age < 3600000 ? Math.floor(age / 60000) + 'm ago' : Math.floor(age / 3600000) + 'h ago';
    activity.push([num(now), 'playing · ' + when]);
  }

  container.replaceChildren();
  for (const [items, name] of [[estimates, 'estimates'], [activity, 'activity']]) {
    if (!items.length) continue;
    const row = el('div', name);
    for (const [value, label] of items) {
      const stat = el('div');
      stat.append(el('b', '', value), el('span', '', label));
      row.append(stat);
    }
    container.append(row);
  }
}

function showHistory(history, container) {
  container.replaceChildren();
  if (!history) return;
  const maximum = Math.max(...history.n);
  const day = index => {
    const date = periodDate(history, index);
    const detail = history.by === 'week' ? date.getUTCDate() + ', ' : '';
    return `${MONTHS[date.getUTCMonth()]} ${detail}${date.getUTCFullYear()}`;
  };
  const heading = el('div', 'ends review-heading');
  const legend = el('div', 'review-key');
  legend.append(el('span', 'up', 'Positive'), el('span', 'down', 'Negative'));
  heading.append(el('b', '', `Reviews per ${history.by}`), legend);
  const bars = el('div', 'bars');
  history.n.forEach((x, i) => {
    const b = el('i');
    b.style.height = x ? Math.max(2, (x / maximum) * 38) + 'px' : '0';
    b.style.setProperty('--up', x ? (history.up[i] / x) * 100 + '%' : '0%');
    bars.append(b);
  });
  const dates = el('div', 'ends');
  dates.append(el('span', '', day(0)), el('span', '', day(history.n.length - 1)));
  container.append(heading, bars, dates);
  bars.ariaHidden = 'true';
}
