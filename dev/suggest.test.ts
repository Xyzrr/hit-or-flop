import { convexTest } from 'convex-test';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { chromium } from 'playwright';
import { api, internal } from '../convex/_generated/api';
import schema from '../convex/schema';
import { linked } from '../convex/suggestions';
import { start } from './server.mjs';

const modules = import.meta.glob('../convex/**/*.*s');
const DAY = 864e5, LONG = 'A quiet game about a lighthouse keeper and the sea. '.repeat(10);
const link = (app: string | number) => `https://store.steampowered.com/app/${app}/Some_Game/`;
const page = (app: string, more: any = {}) => ({
  type: 'game', name: `Game ${app}`, steam_appid: +app, is_free: false, price_overview: { initial: 1499 }, short_description: LONG.slice(0, 100), about_the_game: `<p>${LONG}</p>`,
  header_image: 'https://x.steamstatic.com/header.jpg', developers: ['Someone'], publishers: ['Someone'], platforms: { windows: true }, categories: [{ id: 2, description: 'Single-player' }],
  genres: [{ description: 'Action' }], screenshots: Array(6).fill({ path_thumbnail: 'a', path_full: 'b' }), movies: [{ name: 'Trailer', hls_h264: 'v', thumbnail: 'p' }],
  release_date: { coming_soon: false, date: 'Feb 1, 2027' }, content_descriptors: { ids: [] }, ...more,
});
let store: Record<string, any>, counts: Record<string, number>, launched: Record<string, number>, down: boolean, asked: string[];
const real = globalThis.fetch;
beforeEach(() => {
  store = {}; counts = {}; launched = {}; down = false; asked = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (address: any, init?: any) => {
    const url = new URL(String(address.url ?? address));
    if (!url.hostname.includes('steam')) return real(address, init);
    asked.push(url.pathname);
    if (down) return new Response('', { status: 503 });
    if (url.pathname.includes('GetItems')) return Response.json({ response: { store_items: JSON.parse(url.searchParams.get('input_json')!).ids.map(({ appid }: any) => counts[appid] === undefined ? { id: appid, success: 15 } :
      { id: appid, success: 1, reviews: { summary_filtered: { review_count: counts[appid], percent_positive: 90 } }, release: { steam_release_date: (launched[appid] ?? 0) / 1000 } }) } });
    if (url.pathname.includes('Query')) return Response.json({ response: { ids: [], store_items: [] } });
    if (url.pathname.includes('storesearch')) return Response.json({ items: Object.values(store).map(d => ({ type: 'app', id: d.steam_appid, name: d.name })) });
    if (url.pathname.includes('appdetails')) { const app = url.searchParams.get('appids')!; return Response.json({ [app]: { data: store[app] } }); }
    return Response.json({ results: { rollup_type: 'week', rollups: [{ date: Math.floor(Date.now() / 1000) - 7 * 86400, recommendations_up: 5, recommendations_down: 0 }] } });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const add = (app: string, more: any = {}, n = 500) => { store[app] = page(app, more); counts[app] = n; };

test('finds the game in a link', () => {
  expect(linked('I made this! https://store.steampowered.com/app/620/Portal_2/?utm=x')).toBe('620');
  expect(linked('steamcommunity.com/app/620')).toBe('620');
  expect(linked('https://example.com/app/620')).toBeNull();
  expect(linked('Portal 2')).toBeNull();
});

test('answers right away, and keeps anything else to read', async () => {
  const t = convexTest(schema, modules);
  const suggest = (text: string, dev = false) => t.action(api.suggestions.suggest, { text, dev });
  add('11'); add('12', { movies: [] }); add('13', { release_date: { coming_soon: true } }); add('14', {}, 200000); add('15', { name: 'Harbour: The Quiet Light' });
  add('18', { name: 'Harbour: The Quiet Light Demo' });
  add('16', { about_the_game: `<p>${LONG} A masterpiece.</p>` });
  delete counts[13];
  await t.run(ctx => ctx.db.insert('skipped', { app: '17', why: 'too little text' }));
  expect(await suggest(link(11), true)).toEqual({ state: 'review', name: 'Game 11' });
  expect(await suggest(link(12))).toMatchObject({ state: 'no', why: expect.stringContaining('trailer') });
  expect(await suggest(link(13))).toMatchObject({ state: 'no', why: expect.stringContaining('isn’t out yet') });
  expect(await suggest(link(14))).toMatchObject({ state: 'no', why: expect.stringContaining('slider') });
  expect(await suggest(link(99))).toMatchObject({ state: 'no', why: expect.stringContaining('couldn’t find') });
  // A name works too, whole or as the start of only one.
  expect(await suggest('harbour the quiet light')).toEqual({ state: 'review', name: 'Harbour: The Quiet Light' });
  expect(await suggest('Harbour')).toMatchObject({ state: 'review' });
  expect(await suggest('Game')).toEqual({ state: 'note' });
  // The answer never repeats the hint it found.
  expect(JSON.stringify(await suggest(link(16)))).not.toContain('masterpiece');
  asked = [];
  expect(await suggest(link(17))).toMatchObject({ state: 'no', why: expect.stringContaining('longer description') });
  expect(asked).toEqual([]);
  await expect(suggest('x')).rejects.toThrow(/2–500/);
  await expect(suggest('x'.repeat(501))).rejects.toThrow(/2–500/);
  expect(await t.query(internal.suggestions.waiting, {})).toMatchObject({ notes: ['Game'], games: [
    { app: '15', name: 'Harbour: The Quiet Light', times: 2, dev: false }, { app: '11', name: 'Game 11', times: 1, dev: true }] });
});

test('too many at once wait, and a busy Steam loses nothing', async () => {
  const t = convexTest(schema, modules);
  down = true;
  expect(await t.action(api.suggestions.suggest, { text: link(11), dev: false })).toEqual({ state: 'review' });
  expect(await t.action(api.suggestions.suggest, { text: 'Some name', dev: false })).toEqual({ state: 'note' });
  for (let i = 0; i < 8; i++) await t.action(api.suggestions.suggest, { text: `Please add\nmore games ${i}`, dev: false });
  await expect(t.action(api.suggestions.suggest, { text: 'One more', dev: false })).rejects.toThrow(/try again later/);
});

test('nothing joins until it’s approved, then only a week after launch, and never a day', async () => {
  vi.useFakeTimers({ now: Date.parse('2027-03-01T12:00:00Z') });
  const t = convexTest(schema, modules);
  add('11'); add('12');
  launched[12] = Date.now() - 2 * DAY;
  for (const app of ['11', '11', '12']) await t.action(api.suggestions.suggest, { text: link(app), dev: false });
  add('14');
  await t.action(api.suggestions.suggest, { text: link(14), dev: true });
  expect(await t.query(internal.suggestions.next, {})).toEqual([]);
  expect(await t.mutation(internal.suggestions.decide, { approve: ['11', '12', '14', '77'], decline: ['14'] })).toEqual({ approved: ['11', '12'], declined: ['14'], notWaiting: ['77'] });
  expect(await t.query(internal.suggestions.next, {})).toEqual(['11']);
  // A declined game stays declined, however often it's sent.
  expect(await t.action(api.suggestions.suggest, { text: link(14), dev: true })).toMatchObject({ state: 'no' });
  expect(await t.query(internal.suggestions.waiting, {})).toEqual({ games: [], notes: [] });
  // Its page changed between being suggested and being added.
  add('13');
  await t.action(api.suggestions.suggest, { text: link(13), dev: false });
  await t.mutation(internal.suggestions.decide, { approve: ['13'] });
  store[13].movies = [];
  await t.mutation(internal.upkeep.start, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  await t.run(async ctx => {
    expect((await ctx.db.query('games').collect()).map(x => x.app)).toEqual(['11']);
    expect(await ctx.db.query('days').collect()).toEqual([]);
    expect((await ctx.db.query('suggestions').collect()).map(x => [x.app, x.state])).toEqual([['11', 'added'], ['11', 'added'], ['12', 'queued'], ['14', 'no'], ['14', 'no'], ['13', 'no']]);
  });
  expect(await t.action(api.suggestions.suggest, { text: link(11), dev: false })).toEqual({ state: 'here', name: 'Game 11' });
  vi.setSystemTime(Date.now() + 6 * DAY);
  expect(await t.query(internal.suggestions.next, {})).toEqual(['12']);
});

test('the box says what became of a suggestion', async () => {
  const browser = await chromium.launch(), server = await start({ port: 0, exact: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(4000);
    let answer: any = null, sent: any;
    await p.route('**/api/action', route => {
      sent = route.request().postDataJSON().args[0];
      return route.fulfill(answer ? { json: { status: 'success', value: answer, logLines: [] } } : { status: 560, json: { status: 'error', errorMessage: 'x', errorData: 'Please try again later.', logLines: [] } });
    });
    await p.goto(server.url);
    await p.waitForFunction(() => !document.getElementById('opening'));
    await p.click('#suggest');
    const box = p.locator('#suggestBox');
    const what = box.getByPlaceholder('A Steam link, a name, or anything you want to tell us');
    expect(await what.evaluate(e => e === document.activeElement)).toBe(true);
    expect(await box.getByText('support@flopcast.io').isVisible()).toBe(false);
    await box.getByLabel('I worked on this game').check();
    expect(await box.getByText('support@flopcast.io').isVisible()).toBe(true);
    await what.fill('My game');
    await box.getByRole('button', { name: 'Send' }).click();
    await box.getByText('Please try again later.').waitFor();
    expect(await what.inputValue()).toBe('My game');
    answer = { state: 'review', name: '<b>My game</b>' };
    await box.getByRole('button', { name: 'Send' }).click();
    await box.getByText('<b>My game</b> is on our list to look at.').waitFor();
    expect(sent).toEqual({ text: 'My game', dev: true });
    await box.getByRole('button', { name: 'Suggest another' }).click();
    expect(await what.inputValue()).toBe('');
    await p.keyboard.press('Escape');
    await box.waitFor({ state: 'detached' });
  } finally { server.close(); await browser.close(); }
}, 20000);
