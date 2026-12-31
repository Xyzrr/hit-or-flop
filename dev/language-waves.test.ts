import { expect, test } from 'vitest';
import { lifetime } from '../convex/languages';
import { arrivalGroups } from '../site/languages.js';
import { beats } from '../site/history.js';

const period = { from: '2026-05-21', by: 'week' as const };
const history = { ...period, up: [2, 4], down: [0, 0] };
const steps = beats({ out: 'May 21, 2026', facts: { history } }, 6);

test('a language can lead at launch and be a minority by now', async () => {
  const start = Date.parse(period.from) / 1000;
  const reviews = ['german', 'german', 'english', 'english', 'english', 'german'].map((language, i) => ({
    language, recommendationid: String(i), timestamp_created: start + (i ? 604798 + i : 0),
  }));
  const data = await lifetime(async () => ({ query_summary: { total_reviews: 6 }, reviews }), period);
  const facts = { history, ...data, languageTotal: data?.total };
  const groups = arrivalGroups(facts, steps);
  expect(groups.map(g => [g.name, g.start, g.end])).toEqual([
    ['German', 0, 2], ['German', 2, 3], ['English', 3, 6],
  ]);
  expect(groups[0].color).toBe(groups[1].color);
  expect(arrivalGroups({ ...facts, languageWindow: undefined }, steps)).toEqual([]);
  expect(arrivalGroups({ ...facts, history: { ...history, by: 'month' } }, steps)).toEqual([]);
  const frozen = arrivalGroups(facts, beats({ out: 'May 21, 2026', facts }, 4));
  expect(frozen[0].end).toBe(1);
  expect(frozen.at(-1)?.end).toBe(4);
});

test('large games query the exact calendar month and preserve Other across waves', async () => {
  const month = { from: '2024-02-01', by: 'month' as const };
  const totals = new Map([['all', 5000], ['english', 3000], ['schinese', 1100], ['russian', 600]]);
  const first = new Map([['all', 1000], ['english', 100], ['schinese', 700], ['russian', 150]]);
  const data = await lifetime(async (code, _, range) => {
    if (range) expect(range).toEqual({
      date_range_start: Date.parse(month.from) / 1000, date_range_end: Date.parse('2024-03-01') / 1000 - 1,
    });
    return { query_summary: { total_reviews: (range ? first : totals).get(code) } };
  }, month);
  const groups = arrivalGroups({ ...data, history: month, languageTotal: data?.total },
    [{ from: 0, to: 1000 }, { from: 1000, to: 5000 }]);
  expect(groups.map(g => g.end - g.start)).toEqual([100, 700, 150, 50, 2900, 400, 450, 250]);
  expect(groups[3].name).toBe('Other');
  expect(groups[3].color).toBe(groups[7].color);
});

test('incomplete review pages fall back to verified date-filtered totals', async () => {
  const data = await lifetime(async (code, _, range) => ({
    query_summary: { total_reviews: ['all', 'english'].includes(code) ? (range ? 2 : 6) : 0 },
    reviews: [],
  }), period);
  expect(data?.languageWindow?.first).toEqual([{ name: 'English', count: 2 }]);
});
