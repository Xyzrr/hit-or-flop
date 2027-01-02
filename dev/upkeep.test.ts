import { breakdown, lifetime } from '../convex/languages';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api, internal } from '../convex/_generated/api';
import schema from '../convex/schema';
import { historyFrom } from '../convex/steam';
import { clean, cleanNotes } from '../suits.mjs';

// The daily Steam run and the planner, against a made-up Steam. Run with: npm test
const modules = import.meta.glob('../convex/**/*.*s');
const DAY = 864e5, NOW = Date.parse('2027-03-01T12:00:00Z'), LONG = 'A quiet game about a lighthouse keeper and the sea. '.repeat(10);
const open = () => convexTest(schema, modules);
type T = ReturnType<typeof open>;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

// Genres don't follow sizes: the planner takes at most two of a genre a day, so every size needs several.
const row = (app: string, n: number, more: any = {}) => ({
  app, name: `Game ${app}`, art: 'https://x.steamstatic.com/header.jpg', price: 5, solo: true, coop: false, mac: false, demo: ['windows'],
  page: {
    pitch: LONG.slice(0, 100), about: LONG, html: LONG, dev: `Dev ${app}`, pub: 'Pub', out: 'Jan 4, 2027', genres: [['Action', 'RPG', 'Puzzle', 'Racing'][(+app + Math.floor(+app / 12)) % 4]],
    features: [], os: ['windows'], demo: '9' + app, shots: Array(5).fill(['a', 'b']), video: 'v', poster: 'p', bg: null, marketing: '', earlier: '', ...more.page,
  },
  answer: { n, pct: n < 10 ? null : 80, after: '', langs: [], play: null, week: null, now: null },
  history: { by: 'week' as const, from: '2027-01-04', end: '2027-02-28', up: [n], down: [0] }, guesses: [], ...more.game,
});
const load = async (t: T, rows: any[]) => { for (let i = 0; i < rows.length; i += 50) await t.mutation(internal.load.games, { rows: rows.slice(i, i + 50) }); };

// What Steam says: counts by app, new releases, and any trouble.
let steam: { counts: Record<string, number>; fresh: { app: string; n: number; at: number }[]; store: Record<string, any>; answer?: (url: URL) => Response | undefined };
let asked: string[];
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  steam = { counts: {}, fresh: [], store: {} };
  asked = [];
  vi.stubGlobal('fetch', async (address: string) => {
    const url = new URL(address), input = JSON.parse(url.searchParams.get('input_json') ?? '{}');
    asked.push(url.pathname);
    const trouble = steam.answer?.(url);
    if (trouble) return trouble;
    const item = (app: string, n?: number) => n === undefined ? { id: +app, success: 15 } : {
      id: +app, success: 1, name: `Game ${app}`, reviews: { summary_filtered: { review_count: n, percent_positive: 90 } },
      release: { steam_release_date: (steam.fresh.find(x => x.app === app)?.at ?? 0) / 1000 }, platforms: { windows: true },
    };
    if (url.pathname.includes('GetItems')) return Response.json({ response: { store_items: input.ids.map((x: any) => item(String(x.appid), steam.counts[x.appid])) } });
    if (url.pathname.includes('Query')) {
      const { start_date: a, end_date: b } = input.query.filters.release_date_filter, found = steam.fresh.filter(x => x.at / 1000 >= a && x.at / 1000 <= b);
      return Response.json({ response: { ids: found.map(x => ({ appid: +x.app })), store_items: found.map(x => item(x.app, x.n)) } });
    }
    if (url.pathname.includes('appdetails')) { const app = url.searchParams.get('appids')!; return Response.json({ [app]: { data: steam.store[app] } }); }
    const app = url.pathname.split('/').pop()!;
    return Response.json({ results: { rollup_type: 'week', rollups: [{ date: Date.parse('2027-02-01') / 1000, recommendations_up: steam.counts[app] ?? 0, recommendations_down: 0 }] } });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const settle = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);
const job = (t: T) => t.run(ctx => ctx.db.query('jobs').first());
const count = (t: T, app: string) => t.run(async ctx => (await ctx.db.query('answers').withIndex('by_app', q => q.eq('app', app)).unique())!.n);
const store = (app: string, more: any = {}) => ({
  type: 'game', name: `Game ${app}`, steam_appid: +app, is_free: false, price_overview: { initial: 1499 }, short_description: LONG.slice(0, 100), about_the_game: `<p>${LONG}</p>`,
  header_image: 'https://x.steamstatic.com/header.jpg', developers: ['Someone'], publishers: ['Someone'], platforms: { windows: true }, categories: [{ id: 2, description: 'Single-player' }],
  genres: [{ description: 'Action' }], screenshots: Array(6).fill({ path_thumbnail: 'a', path_full: 'b' }), movies: [{ name: 'Trailer', hls_h264: 'v', thumbnail: 'p' }],
  release_date: { coming_soon: false, date: 'Feb 1, 2027' }, content_descriptors: { ids: [] }, ...more,
});

test('refreshes counts and histories, and leaves the open day alone', async () => {
  const t = open();
  await load(t, Array.from({ length: 120 }, (_, i) => row(String(i + 1), 100)));
  await t.mutation(internal.load.catalog, { part: 0 });
  await t.run(ctx => ctx.db.insert('days', { day: iso(NOW), number: 1, apps: ['1', '2', '3', '4', '5', '6'], state: 'open' }));
  for (let i = 1; i <= 120; i++) steam.counts[i] = 105;
  steam.counts[50] = 200; // outgrew its history
  steam.counts[51] = 10; // can't be right
  expect(await t.mutation(internal.upkeep.start, {})).toBe('started');
  expect(await t.mutation(internal.upkeep.start, {})).toBe('running');
  await settle(t);
  expect([await count(t, '1'), await count(t, '7'), await count(t, '50'), await count(t, '51')]).toEqual([100, 105, 200, 100]);
  const { g, h } = await t.run(async ctx => ({
    g: await ctx.db.query('games').withIndex('by_app', q => q.eq('app', '50')).unique(), h: await ctx.db.query('histories').withIndex('by_app', q => q.eq('app', '50')).unique(),
  }));
  expect(g!.n).toBe(200);
  // Free play's packed list follows, apart from the open day, which it leaves out.
  const listed = (await t.query(api.games.catalog, {})).rows.split(';').map(x => x.split(',').slice(0, 2).join());
  expect(listed).toHaveLength(114);
  expect(listed).toEqual(expect.arrayContaining(['50,200', '51,100', '7,105']));
  expect(h!.up).toEqual([200, 0, 0, 0, 0]); // quiet weeks up to today
  expect(await job(t)).toMatchObject({ phase: 'idle', asked: 114, answered: 114 });
  expect((await job(t))!.countedAt! - NOW).toBeLessThan(1000);
  expect(await t.mutation(internal.upkeep.start, {})).toBe('fresh');
});

test('waits when Steam says to slow down, then carries on from the same place', async () => {
  const t = open();
  await load(t, Array.from({ length: 260 }, (_, i) => row(String(i + 1), 100)));
  for (let i = 1; i <= 260; i++) steam.counts[i] = 101;
  let calls = 0;
  steam.answer = url => url.pathname.includes('GetItems') && ++calls === 6 ? new Response('', { status: 429, headers: { 'retry-after': '1200' } }) : undefined;
  await t.mutation(internal.upkeep.start, {});
  while (!(await job(t))!.failures) await vi.advanceTimersToNextTimerAsync();
  const x = (await job(t))!;
  expect([await count(t, '1'), await count(t, '260')]).toEqual([101, 100]);
  expect(x.retryAt! - Date.now()).toBeGreaterThan(19 * 6e4);
  expect(await t.mutation(internal.upkeep.start, {})).toBe('waiting');
  await settle(t);
  expect(await count(t, '260')).toBe(101);
  expect(await job(t)).toMatchObject({ phase: 'idle', asked: 260, answered: 260, failures: 0 });
});

test('picks up a run that died, and ignores the old one', async () => {
  const t = open();
  await load(t, [row('1', 100)]);
  steam.counts[1] = 101;
  await t.run(ctx => ctx.db.insert('jobs', { name: 'steam', run: 4, until: NOW - 1, startedAt: NOW - DAY / 2, phase: 'counts', cursor: null, queue: [], asked: 0, answered: 0, changed: 0, added: 0, failures: 0 }));
  expect(await t.mutation(internal.upkeep.start, {})).toBe('resumed');
  await t.mutation(internal.upkeep.saveCounts, { run: 4, next: null, asked: 1, answered: 1, fresh: [{ app: '1', n: 999, pct: 90 }], histories: [] });
  expect(await count(t, '1')).toBe(100);
  await settle(t);
  expect(await count(t, '1')).toBe(101);
});

test("doesn't call it a refresh when Steam leaves games out", async () => {
  const t = open();
  await load(t, Array.from({ length: 10 }, (_, i) => row(String(i + 1), 100)));
  for (let i = 1; i <= 5; i++) steam.counts[i] = 101;
  await t.mutation(internal.upkeep.start, {});
  await settle(t);
  expect(await job(t)).toMatchObject({ asked: 10, answered: 5 });
  expect((await job(t))!.countedAt).toBeUndefined();
  expect(await count(t, '9')).toBe(100);
});

test('adds new games that suit the site, and remembers the ones that do not', async () => {
  const t = open();
  await load(t, [row('1', 100)]);
  steam.counts[1] = 100;
  const bad: Record<string, any> = {
    12: { about_the_game: `<p>${LONG}</p><p>The Winter DLC is out.</p>` }, 13: { content_descriptors: { ids: [3] } }, 14: { movies: [] },
    15: { price_overview: undefined }, 16: { movies: [{ name: 'Major Update Trailer', hls_h264: 'v', thumbnail: 'p' }] },
  };
  for (const app of ['1', '11', '12', '13', '14', '15', '16', '17']) {
    steam.fresh.push({ app, n: 1500, at: NOW - 20 * DAY });
    steam.counts[app] ??= 1500;
    steam.store[app] = store(app, bad[app]);
  }
  steam.store[17] = store('17', { is_free: true, price_overview: undefined });
  steam.fresh.push({ app: '18', n: 5000, at: NOW - 2 * DAY }); // still in its first week
  await t.mutation(internal.upkeep.start, {});
  await settle(t);
  const { games, skipped } = await t.run(async ctx => ({ games: await ctx.db.query('games').collect(), skipped: await ctx.db.query('skipped').collect() }));
  expect(games.map(x => x.app).sort()).toEqual(['1', '11', '17']);
  expect(games.find(x => x.app === '17')).toMatchObject({ price: 0, genres: ['Action', 'Free To Play'], n: 1500 });
  expect(skipped.map(x => x.app).sort()).toEqual(['12', '13', '14', '15', '16']);
  // The next day, nothing is looked at twice.
  vi.setSystemTime(Date.now() + DAY);
  asked = [];
  await t.mutation(internal.upkeep.start, {});
  await settle(t);
  expect(asked.filter(x => x.includes('appdetails'))).toEqual([]);
});

const sized = [5, 20, 30, 40, 80, 200, 400, 700, 1500, 3000, 12000, 40000];
const catalog = (days: number, more: (i: number) => any = () => ({})) => Array.from({ length: days * 12 }, (_, i) => row(String(i + 1), sized[i % 12], more(i)));
const planned = (t: T) => t.run(ctx => ctx.db.query('days').withIndex('by_day').collect());

test('plans days after the last one only when the plan runs short', async () => {
  const t = open();
  await load(t, catalog(10));
  const first = { day: iso(NOW + 19 * DAY), number: 62, apps: ['1', '2', '3', '4', '5', '6'] };
  await t.run(ctx => ctx.db.insert('days', first));
  expect((await t.mutation(internal.plan.extend, {})).added).toEqual([iso(NOW + 20 * DAY), iso(NOW + 21 * DAY)]);
  expect((await t.mutation(internal.plan.extend, {})).added).toEqual([]);
  const days = await planned(t);
  expect(days[0]).toMatchObject(first);
  expect(days.map(x => x.number)).toEqual([62, 63, 64]);
  const apps = days.flatMap(x => x.apps);
  expect(new Set(apps).size).toBe(18);
  for (const d of days.slice(1)) {
    const n = await Promise.all(d.apps.map(app => count(t, app)));
    expect(n.some(x => x < 50) && n.some(x => x >= 1000) && n.some(x => x >= 50 && x < 1000)).toBe(true);
  }
});

test('leaves out unsafe, skipped and hinting games, and follows the demo rule', async () => {
  const t = open();
  // Rotate genres across batches. Otherwise the demo filter leaves all
  // eligible flops in just two genres, which can both hit the daily cap.
  const genres = ['Action', 'RPG', 'Puzzle', 'Racing'];
  await load(t, catalog(12, i => ({
    ...i % 3 === 0 && { game: { demo: null } },
    page: {
      genres: [genres[(i + Math.floor(i / sized.length)) % genres.length]],
      ...i % 5 === 0 && { about: LONG + ' Now with free updates!' },
    },
  })));
  await t.run(async ctx => { await ctx.db.insert('unsafe', { app: '2', why: 'label' }); await ctx.db.insert('skipped', { app: '3', why: 'famous' }); });
  const out = await t.mutation(internal.plan.extend, { ahead: 3 });
  expect(out.added[0]).toBe(iso(NOW)); // nothing was planned, so from today
  expect(out.loosened).toEqual([]);
  for (const app of (await planned(t)).flatMap(x => x.apps)) {
    expect(['2', '3']).not.toContain(app);
    expect((+app - 1) % 3).not.toBe(0);
    expect((+app - 1) % 5).not.toBe(0);
  }
});

test('a shortage never fills Daily slots with games without demos', async () => {
  vi.stubEnv('DAILY_DEMOS', 'any');
  const t = open();
  await load(t, catalog(2, i => i < 5 ? {} : i % 2 ? { game: { demo: [] } } : { page: { demo: null } }));
  expect((await t.mutation(internal.plan.extend, { ahead: 2 })).added).toEqual([]);
  expect(await planned(t)).toEqual([]);
});

test('the importer checks the platform and demo target even when changing a lineup', async () => {
  const t = open();
  await load(t, catalog(1, i => i === 6 ? { game: { demo: null } } : i === 7 ? { page: { demo: '0' } } : i === 8 ? { page: { demo: '9' } } : {}));
  const day = { day: iso(NOW + 5 * DAY), number: 1, apps: ['1','2','3','4','5','6'] };
  await t.mutation(internal.load.days, { rows: [day] });
  for (const app of ['7','8','9']) {
    const bad = { ...day, apps: [...day.apps.slice(0, 5), app] };
    await expect(t.mutation(internal.load.days, { rows: [bad], change: true })).rejects.toThrow(/demo/);
  }
  expect((await planned(t))[0].apps).toEqual(day.apps);
  vi.setSystemTime(NOW + 5 * DAY);
  const result = await t.mutation(internal.load.days, { rows: [{ ...day, apps: [...day.apps].reverse() }], change: true });
  expect(result.started).toBe(1);
});

test('old games can return after 180 days, still with demos', async () => {
  const t = open();
  await load(t, catalog(1));
  await t.mutation(internal.plan.extend, { ahead: 2 });
  vi.setSystemTime(NOW + 400 * DAY);
  const later = await t.mutation(internal.plan.extend, { ahead: 1 });
  expect(later.added.length).toBeGreaterThan(0);
  expect(later.loosened.length).toBeGreaterThan(0);
  for (const d of await planned(t)) expect(new Set(d.apps).size).toBe(6);
});

test('health tells nothing about coming games', async () => {
  const t = open();
  await load(t, catalog(3));
  await t.mutation(internal.plan.extend, { ahead: 1 });
  expect(await t.query(api.upkeep.health, {})).toEqual({ plannedThrough: iso(NOW + DAY), reviewsCheckedAt: null, gamesAddedAt: null, lastRun: null });
});

test('passes over games that are not safe to stream', async () => {
  const t = open(), bad: Record<string, any> = {
    11: {}, 12: { ratings: { esrb: { rating: 'ao' } } }, 13: { content_descriptors: { ids: [2, 5], notes: 'Contains violence and some nudity.' } },
    14: { short_description: 'Pick a gun and go on a killing spree across the whole city tonight.' },
    15: { content_descriptors: { ids: [2, 5], notes: 'Blood and gore. There is no nudity or sexual content.' }, ratings: { esrb: { rating: 'm' } } },
  };
  for (const [app, more] of Object.entries(bad)) { steam.fresh.push({ app, n: 1500, at: NOW - 20 * DAY }); steam.counts[app] = 1500; steam.store[app] = store(app, more); }
  await load(t, [row('1', 100)]);
  steam.counts[1] = 100;
  await t.mutation(internal.upkeep.start, {});
  await settle(t);
  const got = await t.run(async ctx => ({ games: await ctx.db.query('games').collect(), skipped: await ctx.db.query('skipped').collect() }));
  expect(got.games.map(x => x.app).sort()).toEqual(['1', '11', '15']);
  expect(got.skipped.every(x => x.why === 'not safe to stream')).toBe(true);
  for (const x of ['You slaughter innocent civilians.', 'Kill all humans.', 'a mass shooting']) expect(clean(x)).toBe(false);
  for (const x of ["Don't shoot civilians.", 'Shoot aliens and save humanity.', 'Kill Crewmates and frame bystanders.', 'Drapes and grapes', 'Therapist']) expect(clean(x)).toBe(true);
  expect(cleanNotes(undefined)).toBe(true);
});

test('reads both kinds of history', () => {
  const at = (day: string, up: number) => ({ date: Date.parse(day) / 1000, recommendations_up: up, recommendations_down: 1 });
  expect(historyFrom({ results: { rollup_type: 'month', rollups: [at('2026-10-01', 5), at('2027-01-01', 2)] } }, NOW))
    .toEqual({ by: 'month', from: '2026-10-01', end: '2027-03-01', up: [5, 0, 0, 2, 0, 0], down: [1, 0, 0, 1, 0, 0] });
  expect(historyFrom({ results: { rollup_type: 'week', rollups: [] } }, NOW)).toBeNull();
});

test('language backfill covers older answers, preserves scoring and skips recently refreshed games', async () => {
  const t = open();
  await t.run(async ctx => {
    await ctx.db.insert('answers', { app: '123', ...row('123', 10).answer });
  });
  expect(await t.query(internal.languages.pending, {})).toEqual(['123']);
  const data = breakdown(new Map([['english', 2], ['schinese', 1]]));
  expect(data.total).toBe(3);
  expect(data.langs.map(x => x.name)).toEqual(['English', 'Simplified Chinese']);
  expect(data.langs[0].share).toBeCloseTo(66.67);
  await t.mutation(internal.languages.save, { rows: [{ app: '123', result: data }] });
  expect(await t.query(internal.languages.pending, {})).toEqual([]);
  expect(await t.run(ctx => ctx.db.query('answers').first())).toMatchObject({ n: 10, languageTotal: 3, langs: data.langs });
});

test('lifetime languages require complete pages and count overlapping reviews once', async () => {
  const review = (recommendationid: string, language = 'english') => ({ recommendationid, language });
  const first = { query_summary: { total_reviews: 3 }, reviews: [review('1'), review('2')], cursor: 'more' };
  expect(await lifetime(async () => first)).toBeNull();
  const result = await lifetime(async (_, cursor) => cursor ? { reviews: [review('2'), review('3', 'german')] } : first);
  expect(result?.total).toBe(3);
  expect(result?.langs[1].share).toBeCloseTo(33.33);
});

test('large games use lifetime counts with the unqueried tail in Other', async () => {
  const totals = new Map([['all', 5000], ['english', 3000], ['schinese', 1100], ['russian', 600]]);
  const result = await lifetime(async code => ({ query_summary: { total_reviews: totals.get(code) } }));
  expect(result?.langs.map(x => x.share)).toEqual([60, 22, 12, 6]);
  expect(result?.langs[3].name).toBe('Other');
});

test('catalog keeps game and demo platforms distinct through backfill and new listings', async () => {
  const t = open();
  await load(t, [row('1', 42, { page: { os: ['windows', 'linux'] }, game: { demo: ['linux'] } })]);
  await t.run(async ctx => {
    const g = await ctx.db.query('games').first();
    await ctx.db.patch('games', g!._id, { os: undefined });
  });
  expect((await t.mutation(internal.load.catalog, { part: 0 })).changed).toBe(1);
  expect((await t.mutation(internal.load.catalog, { part: 0 })).changed).toBe(0);
  await load(t, [row('2', 10, { page: { os: ['mac', 'windows'] }, game: { demo: ['windows', 'mac'] } })]);
  const flags = (await t.query(api.games.catalog, {})).rows.split(';').map(s => Number(s.split(',')[2]));
  expect(flags).toEqual([512 + 1 + 8 + 32 + 64 + 256, 512 + 1 + 8 + 4 + 32 + 16 + 128]);
});

test('Free play preference follows notes and numeric guesses in either order', async () => {
  const t = open();
  await load(t, [row('1', 2), row('2', 3, { page: { marketing: 'Demo' } })]);
  await t.mutation(internal.load.catalog, { part: 0 });
  const flags = async () => (await t.query(api.games.catalog, {})).rows.split(';').map(s => !!(+s.split(',')[2] & 1024));
  const note = (marketing: string) => t.mutation(internal.load.pages, { rows: [{ app: '1', marketing }] });
  const seed = (app: string) => t.mutation(internal.guesses.addAi, { guesses: [{ app, player: 'ai-test', reviews: 20 }] });
  await seed('1');
  expect(await flags()).toEqual([false, false]);
  await note('Campaign');
  await t.mutation(api.guesses.save, { app: '2', player: 'a'.repeat(36), reviews: 0 });
  expect(await flags()).toEqual([true, true]);
  await note('  ');
  expect(await flags()).toEqual([false, true]);
  await note('Playtest');
  await seed('2');
  await t.mutation(internal.guesses.removeAi, {});
  expect(await flags()).toEqual([false, true]);
  await t.mutation(internal.load.catalog, { part: 0 });
  expect(await flags()).toEqual([false, true]);
});
