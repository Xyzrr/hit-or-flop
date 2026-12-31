import { expect, test } from 'vitest';
import { beats, historyOf, recentReviews } from '../site/history.js';

function game(from = '2026-12-01', by = 'week') {
  const history = { from, by, up: [2, 2, 2, 2, 100], down: [1, 1, 1, 1, 0] };
  return { out: 'Dec 1, 2026', facts: { history } };
}

test('recent reviews omit the incomplete week and require enough reviews', () => {
  const history = historyOf(game());
  expect(recentReviews(history, 112)).toEqual({ n: 12, pct: 66, from: '2026-12-01', to: '2026-12-28' });
  expect(recentReviews(history, 11)).toBeNull();
  expect(recentReviews(null, 112)).toBeNull();
});

test('monthly review dates handle leap years and omit the current month', () => {
  const g = game('2023-11-01', 'month');
  g.facts.history.up[3] = 19;
  expect(recentReviews(historyOf(g), 129)).toEqual({ n: 20, pct: 95, from: '2024-02-01', to: '2024-02-29' });
});

test('the reveal distinguishes early access, late reviews and missing history', () => {
  expect(beats(game('2026-11-01'), 112)[0].label).toBe('First week of early access');
  expect(beats(game('2026-12-10'), 112)[0]).toEqual({ label: 'First week', from: 0, to: 0 });
  expect(beats(game('2026-12-04'), 112)).toEqual([{ label: 'Now', from: 0, to: 112 }]);
  expect(beats({}, 0)).toEqual([{ label: 'Now', from: 0, to: 0 }]);
});
