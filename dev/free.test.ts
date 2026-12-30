import { expect, test } from 'vitest';
import { MIXES, pickSix, recency, remember, sample } from '../site/mix.js';

test('previously dealt games rotate oldest first even across filter changes', () => {
  const apps = ['1', '2', '3', '4', '5', '6'];
  const seen = remember({ seen: ['1', '7', '8', '2'], apps });
  expect(seen).toEqual(['7', '8', ...apps]);
  const rank = recency({ seen, apps });
  const eligible = ['6', '7', '2', '8', '1', '9', '10', '3'].map(app => ({ app, n: 5 }));
  eligible.sort((a, b) => rank(a) - rank(b));
  const pool = eligible.filter(g => rank(g) <= rank(eligible[5]));
  const mix = MIXES[0];
  const picks = pickSix(sample(pool, mix, () => false, () => 0, new Set(['6', '3'])), mix);
  expect(new Set(picks.map(g => g.app))).toEqual(new Set(['9', '10', '7', '8', '1', '2']));
});

test('the preferred pool only competes within the chosen age and review band', () => {
  const games = [1, 200, 3000].flatMap(n => Array.from({ length: 12 }, (_, i) =>
    ({ app: String(i), n, old: i >= 8 })));
  const preferred = new Set(['0', '1', '2', '3', '8', '9', '10', '11']);
  for (const [r, expected] of [[0.5, true], [0.9, false]] as const) {
    const pool = sample(games, MIXES[0], g => g.old, () => r, preferred);
    expect(new Set(pool).size).toBe(12);
    expect(pool.every(g => !g.old && preferred.has(g.app) === expected)).toBe(true);
    expect(pickSix(pool, MIXES[0]).map(g => g.n)).toEqual([3000, 3000, 200, 200, 1, 1]);
  }
  expect(sample(games, MIXES[0], g => g.old, () => 0, new Set()).every(g => g.old)).toBe(true);
});
