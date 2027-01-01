import { answered, finished, nextGame } from './save.js';
import { Data } from './data.js';
import { $, el } from './dom.js';
import { outcome } from './rules.js';
import { saved, refreshProgress } from './state.js';

const dates = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const list = $('pastDays');

function progress({ day, apps }) {
  const guesses = saved.day === day ? saved.g : saved.history[day] ?? [];
  const prior = saved.lineups[day];
  const changed = prior ? apps.findIndex((app, i) => app !== prior[i]) : -1;
  return changed < 0 ? guesses : guesses.slice(0, changed);
}

// Fetch scores only for completed rounds. The row stays usable if the lookup fails.
async function score(row, guesses, label) {
  const { games } = await Data.lineup(row.day);
  if (games.length !== 6 || games.some((g,i) => g.app !== row.apps[i] || !Number.isInteger(g.n))) return;
  const total = games.reduce((sum, game, i) => sum + outcome(guesses[i], game.n).pts, 0);
  label.textContent = total + '/600 ✓';
}

function ticket(row) {
  const guesses = progress(row), n = answered(guesses);
  const button = el('button', 'pastDaily');
  const name = el('span', '', 'Daily #' + row.number);
  name.append(el('small', '', dates.format(new Date(row.day))));
  const action = el('b', '', n === 6 ? 'Results ✓' : n ? 'Resume · ' + (nextGame(guesses) + 1) + '/6' : 'Play');
  if (n === 6) {
    button.classList.add('finished');
    score(row, guesses, action).catch(() => {});
  }
  button.append(name, action);
  // Replace the dialog entry. Back returns to the round that opened it.
  button.onclick = () => location.replace('?past=' + row.day);
  return button;
}

export async function browse(before, current, fallback) {
  const loading = el('p', '', 'Loading past Dailies…');
  loading.role = 'status';
  if (before) list.lastElementChild.remove();
  else list.replaceChildren();
  list.append(loading);
  try {
    const { days, next } = await Data.archive(before || Data.today());
    if (!current()) return;
    refreshProgress();
    if (fallback && !next && days.every(row => finished(progress(row)))) return fallback();
    if (!days.length) {
      loading.textContent = 'No past Dailies yet. Check back tomorrow.';
      return;
    }
    loading.replaceWith(...days.map(ticket));
    if (next) {
      const more = el('button', 'link', 'Older Dailies');
      more.onclick = () => browse(next, current);
      list.append(more);
    }
  } catch {
    if (!current()) return;
    if (fallback) return fallback();
    loading.textContent = 'Couldn’t load past Dailies. ';
    const retry = el('button', 'link', 'Try again');
    retry.onclick = () => browse(before, current);
    loading.append(retry);
  }
}
