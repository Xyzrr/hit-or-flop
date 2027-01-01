#!/usr/bin/env node
// Plays the whole game in muted, hidden browsers at desktop and phone sizes, and fails if anything is off.
//   npm run check          everything
//   npm run check quick    without the crowds
// It uses the preview's saved games and its own server, so nothing reaches the live site. Screenshots go in .preview/shots/.
import { chromium, webkit } from 'playwright';
import { MIXES, band, pickSix, sample } from '../site/mix.js';
import { estimate, roundTitle, outcome, scoreBands, height, percentile, comparisonText, decodeFree, encodeFree } from '../site/rules.js';
import { mkdirSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { GENRES, pack } from '../convex/catalog.ts';
import { start, dayCounts, descriptions } from './server.mjs';

for (const [i, title] of ['Out of Touch', 'Armchair Critic', 'In the Loop', 'Trendspotter', 'Tastemaker', 'Visionary', 'Oracle'].entries()) {
  assert.equal(roundTitle(i * 100), title);
  if (i < 6) assert.equal(roundTitle(i * 100 + 99), title);
}

const apps = ['7', '20', '19', '400', '5', '6'];
const guesses = [0, 5, 100000, 22001, 42, 17];
const freeCode = encodeFree(apps, guesses);
assert.deepEqual(decodeFree(freeCode), { apps, guesses });
for (const bad of ['free1-', freeCode.replace('7.', '20.'), freeCode.replace('7.', ''), freeCode + '-ex-tra', 'dare-1-x'])
  assert.equal(decodeFree(bad), null);

const certain = estimate(Array(6).fill({ tiers: [0, 0, 0, 1, 0, 0] }));
assert.equal(certain[60], 1);
assert.equal(estimate([null]), null);
const mixed = estimate([{ tiers: [1, 0, 0, 0, 0, 1] }, { tiers: [0, 0, 0, 300, 0, 100] }]);
assert.deepEqual(mixed.filter(Boolean), [0.375, 0.125, 0.375, 0.125]);
assert.equal(percentile(mixed, 150 / 5), 50);
assert.equal(percentile([0, 0], 1), null);
assert.equal(percentile([1, 0], 1), 100);
assert.equal(percentile([0, 1], 1), 0);
assert.equal(percentile([12, 88], 1), 12);
assert.equal(percentile([21, 79], 1), 21);
assert.equal(comparisonText([0, 1], 1), 'Everyone scored the same or higher');
assert.equal(comparisonText([1, 300], 1), 'Fewer than 1% of players scored lower');
assert.equal(comparisonText([14, 86], 1), 'You were closer than 14% of players');
for (const guess of [0, 3, 9, 11, 12, 20, 300, 5000, 100000]) {
  const bands = scoreBands(guess);
  for (const { low, high } of bands) {
    for (const n of [low - 1, low, guess, high, high + 1]) {
      if (n < 0 || !Number.isFinite(n)) continue;
      assert.equal(bands.find(b => n >= b.low && n <= b.high).points, outcome(guess, n).pts);
    }
  }
}

for (const mix of MIXES) {
  const pool = [5, 15, 49, 50, 100, 300, 999, 1000, 10000].map(n => ({ n }));
  assert.deepEqual(pickSix(pool, mix).map(x => band(x.n)), mix);
  const narrow = pickSix([10, 10, 10, 10, 10, 10, 20, 49].map(n => ({ n })), mix);
  assert.equal(new Set(narrow).size, 6);
  assert.deepEqual([...new Set(narrow.map(x => x.n))].sort(), [10, 20, 49]);
  // Two hits among thousands of small games are always found, and a catalog without any still gives six.
  const small = Array.from({ length: 3000 }, (_, i) => ({ n: i % 900 }));
  const found = pickSix(sample([...small, { n: 1500 }, { n: 40000 }], mix, g => g.n % 7 === 0), mix);
  assert.deepEqual(found.map(x => band(x.n)), mix);
  assert.equal(new Set(found).size, 6);
  const tiny = Array.from({ length: 6 }, (_, i) => ({ n: i }));
  assert.equal(new Set(pickSix(sample(tiny, mix, () => false), mix)).size, 6);
}

const began = Date.now(),
  quick = process.argv[2] === 'quick';
const shots = new URL('../.preview/shots/', import.meta.url).pathname;
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Guesses for the first daily, worked out from the saved answers. The last one is exact, which sets off the big finish.
const counts = await dayCounts('2026-12-29');
const times = by => counts.map((n, i) => Math.round(n * by[i]));
const GUESSES = times([1, 200, 1, 1.6, 80, 1]),
  POINTS = [100, 0, 100, 50, 0, 100],
  TOTAL = 350;
const FRIEND = times([1.3, 1, 1, 1, 1, 1]),
  FRIEND_TOTAL = 575;
const TODAY = new Date('2026-12-29T15:00:00'),
  TOMORROW = new Date('2026-12-30T09:00:00');
const SIZES = {
  desktop: [chromium, { viewport: { width: 1280, height: 800 } }],
  phone: [webkit, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
};
// Nothing a test browser plays may reach the speakers.
const mute = () => {
  const connect = AudioNode.prototype.connect,
    play = HTMLMediaElement.prototype.play;
  AudioNode.prototype.connect = function (to, ...rest) {
    return to instanceof AudioDestinationNode ? to : connect.call(this, to, ...rest);
  };
  HTMLMediaElement.prototype.play = function () {
    this.muted = true;
    return play.call(this);
  };
};

async function checkSize(size, [type, options]) {
  const browser = await type.launch(type === chromium ? { args: ['--mute-audio'] } : {});
  const story = async (name, play, extra) => {
    const server = await start({ port: 0, exact: true }),
      problems = [],
      t = Date.now();
    const context = await browser.newContext({ ...options, ...extra }),
      page = await context.newPage();
    await context.addInitScript(mute);
    // Keep real navigation timing when Playwright replaces performance with its clock.
    await context.addInitScript(() => {
      window.navigationEntries = performance.getEntriesByType.bind(performance);
    });
    page.setDefaultTimeout(25000);
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => {
      if (m.type() === 'warning' && m.text().startsWith('crowd ')) problems.push(m.text());
      if (m.type() === 'error' && !/Failed to load resource|access control checks/.test(m.text())) problems.push(m.text());
    });
    const shot = label => page.screenshot({ path: `${shots}${size}-${name}-${label}.png` });
    try {
      await page.clock.setFixedTime(TODAY);
      await context.addInitScript(() => { performance.getEntriesByType = window.navigationEntries; });
      await play({ page, server, shot });
      assert.deepEqual(problems, []);
      console.log(`✓ ${size}, ${name} (${((Date.now() - t) / 1000).toFixed(0)}s)`);
    } catch (e) {
      await shot('failed').catch(() => {});
      throw new Error(`${size}, ${name}: ${[e.message, ...problems].join('\n')}`);
    } finally {
      await context.close();
      server.close();
    }
  };
  try {
    // Keep animation timing meaningful as more crowd sizes are added.
    // Running every scene at once can starve the jackpot of animation frames.
    const queue = [...stories, ...(quick ? [] : crowds)];
    async function worker() {
      while (queue.length) await story(...queue.shift());
    }
    await Promise.all(Array.from({ length: 8 }, worker));
  } finally {
    await browser.close();
  }
}

const text = (page, id) => page.evaluate(id => document.getElementById(id).innerText.replace(/\s+/g, ' ').trim(), id);
const ready = page =>
  page.waitForFunction(() => {
    const b = document.getElementById('start');
    return !document.getElementById('opening') && !b.hidden && b.textContent;
  });
async function forecast(page, guess) {
  await page.waitForSelector('.reading #range', { state: 'attached' });
  await page.click('#sign');
  await page.fill('#exactIn', String(guess));
  await page.click('#exact .go');
  await page.waitForFunction(n => document.getElementById('signNum').textContent === n, guess.toLocaleString('en-US'));
}
// A full two-beat jackpot also plays the takeoff and return under parallel browser load.
const landed = page => page.waitForSelector('.landed #next', { timeout: 45000 });

for (const [count, name] of [[0, 'Nailed it'], [9, 'Nailed it'], [10, 'Spot on!'], [99, 'Spot on!'],
  [100, 'Exactly right!'], [999, 'Exactly right!'], [1000, 'Exactly right!'], [10000, 'Exactly right!'], [11362, 'WTF.']]) {
  assert.equal(outcome(count, count).name, name);
  assert.equal(outcome(count, count).pts, 100);
  assert.equal(outcome(count + 1, count).effect, null);
}

// Free play works from the packed catalog, and from whole rows when the database has no packed catalog yet.
const stories = [
  ['archive', async ({ page, server, shot }) => {
    await page.clock.setFixedTime(TOMORROW);
    await page.goto(server.url);
    await ready(page);
    await page.click('#start');
    const finishTurn = async n => {
      await forecast(page, n);
      await page.click('#go');
      await landed(page);
      await page.click('#next');
    };
    for (let i=0; i<6; i++) await finishTurn(20+i);
    await page.click('#keepPlaying');
    await page.waitForSelector('.pastDaily');
    await shot('archive');
    await page.click('#customTab');
    await page.waitForSelector('#choices:enabled');
    await page.click('#pastTab');
    await page.click('.pastDaily');
    await page.waitForSelector('.reading #go');
    await page.click('#gameTabs button:nth-child(6)');
    await finishTurn(39);
    await page.waitForSelector('#gameTabs button:first-child[aria-current]');
    await finishTurn(34);
    await page.click('#daily');
    await page.click('#keepPlaying');
    await page.waitForSelector('.pastDaily');
    assert.match(await text(page,'pastDays'), /Resume · 2\/6/);
    await page.click('.pastDaily');
    await page.waitForSelector('.reading #go');
    for (let i=1; i<5; i++) await finishTurn(34+i);
    await page.click('#keepPlaying');
    await page.waitForSelector('.pastDaily.finished');
    await page.waitForFunction(() => document.querySelector('.pastDaily.finished b').textContent.includes('/600'));
    await page.click('.pastDaily.finished');
    await page.waitForSelector('.recapping #keepPlaying');
    const save = await page.evaluate(() => JSON.parse(localStorage.flopcast));
    assert.deepEqual(save.g, [20,21,22,23,24,25]);
    assert.deepEqual(save.history['2026-12-29'], [34,35,36,37,38,39]);
    assert.equal(save.streak, 1);
    await page.click('#daily');
    await page.click('#keepPlaying');
    await page.waitForSelector('#choices:enabled');
  }, { reducedMotion: 'reduce' }],

  ['navigation', async ({ page, server }) => {
    await page.goto(server.url + 'style.css');
    await page.goto(server.url);
    await ready(page);
    for (const [button, dialog] of [['friends','social'], ['freeplay','filters'], ['suggest','suggestBox']]) {
      await page.click('#' + button);
      const open = page.locator('#' + dialog + '[open]');
      await open.waitFor();
      await page.goBack();
      await open.waitFor({ state: 'hidden' });
      await page.goForward();
      await open.waitFor();
      await page.goBack();
      await open.waitFor({ state: 'hidden' });
    }
    await page.click('#start');
    await forecast(page, 123);
    await page.goBack();
    await page.waitForSelector('.home #start');
    await page.goForward();
    await page.waitForSelector('.reading #go:enabled');
    assert.equal(await text(page, 'signNum'), '123');
    await page.click('#go');
    await page.goBack();
    await page.waitForSelector('.home #start');
    assert.equal(await text(page, 'start'), 'Keep going');
    await page.goForward();
    await landed(page);
    await page.click('#revisit');
    await page.goBack();
    await page.waitForSelector('.landed:not(.revisiting) #next');
    await page.click('#next');
    await page.goBack();
    await page.waitForSelector('.home #start');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.flopcast).g), [123]);
    await page.goBack();
    assert.equal(page.url(), server.url + 'style.css');
  }],
  ['locale', async ({ page, server }) => {
    await page.goto(server.url + '?guess=10&count=12345&show=read');
    await page.click('#sign');
    for (const input of ['１２.３４５', '۱۲٬۳۴۵', '١٢٬٣٤٥']) {
      await page.fill('#exactIn', input);
      assert.equal(await page.inputValue('#exactIn'), '12345');
    }
    await page.click('#exact .go');
    await page.waitForFunction(() => document.getElementById('signNum').textContent === '12.345');
    await page.click('#go');
    await landed(page);
    assert.equal(await text(page, 'count'), '12.345');
    assert.equal(await text(page, 'pay'), '+100');
    await page.evaluate(async () => {
      const { usd, releaseDate } = await import('/format.js');
      if (!usd(12.5).includes('12,50') || releaseDate('Jan 4, 2027') !== '04.01.2027'
        || releaseDate('Coming soon') !== 'Coming soon') throw Error('Unexpected German display format');
    });
  }, { locale: 'de-DE', timezoneId: 'America/Los_Angeles', reducedMotion: 'reduce' }],
  ...[[150, 'launch'], [11362, 'freeze'], [1001, 'skip'], [11362, 'calm']].map(([guess, mode]) => [
    'exact-' + mode,
    async ({ page, server, shot }) => {
      await page.goto(`${server.url}?guess=${guess}&count=${guess}&show=read`);
      await page.click('#go');
      if (mode === 'freeze' || mode === 'skip') {
        await page.waitForSelector('#jack.freeze', { timeout: 45000 });
        assert.equal(await page.isVisible('#jack span'), false);
        if (mode === 'skip') await page.click('#skip');
        else {
          await page.waitForSelector('#jack.reveal');
          assert.equal(await text(page, 'jack'), '11,362 WTF.');
          await shot('freeze');
        }
      }
      if (mode === 'launch' || mode === 'freeze') await page.waitForSelector('#jack.on');
      await landed(page);
      assert.ok(await page.isHidden('#jack'));
      assert.equal(await text(page, 'tier'), mode === 'launch' ? 'Exactly right!' : 'WTF.');
      assert.equal(await text(page, 'pay'), '+100');
    },
    mode === 'calm' ? { reducedMotion: 'reduce' } : {},
  ]),
  ...['free', 'free-old'].map(name => [
    name,
    async ({ page, server, shot }) => {
      const useLifetime = name === 'free';
      const genres = i => [i === 3 ? 'Action' : 'Strategy'], out = i => i === 4 ? 'Jan 1, 2020' : 'Dec 20, 2026';
      const reviews = app => [20, 500, 5000][Number(app) % 3];
      // A small paginated catalog, including games with Windows-only demos.
      const games = Array.from({ length: 18 }, (_, i) => ({
        app: String(800000 + i), name: 'Sample ' + i, art: '', price: 5, solo: true, coop: i >= 3, mac: true,
        demo: i ? [i === 1 ? 'windows' : 'mac'] : null,
      }));
      await page.route('**/api/query', async route => {
        const call = route.request().postDataJSON(), args = call.args[0];
        const success = value => route.fulfill({ json: { status: 'success', value, logLines: [] } });
        if (call.path === 'guesses:histogram' && Number(args.app) >= 800000 && Number(args.app) < 800018)
          return success(name === 'free' ? { bars: [2], tiers: [1, 0, 0, 0, 0, 1] } : null);
        if (call.path === 'games:catalog') {
          if (name === 'free-old') return route.fulfill({ json: { status: 'error', errorMessage: 'Server Error', logLines: [] } });
          const rows = games.map((g, i) => pack({ ...g, os: ['windows', 'mac', 'linux'], genres: genres(i), out: out(i), n: reviews(g.app) }));
          return success({ genres: GENRES, rows: rows.join(';') });
        }
        assert.ok(name === 'free-old' || call.path !== 'games:list', 'the packed catalog should be enough');
        if (call.path === 'games:list') {
          const offset = Number(args.paginationOpts.cursor);
          return success({ page: games.slice(offset, offset + 9), continueCursor: '9', isDone: offset === 9 });
        }
        if (call.path === 'games:page' && Number(args.app) >= 800000 && Number(args.app) < 800018) {
          const i = Number(args.app) - 800000, { name, art, price } = games[i];
          return success({ app: args.app, game: { name, art, price: useLifetime ? price : 0, demo: games[i].demo }, os: ['windows', 'mac', 'linux'], demo: i ? String(900000 + i) : null, genres: useLifetime ? genres(i) : [...genres(i), 'Free To Play'],
            out: out(i), dev: 'Studio', pub: 'Studio', shots: [], features: [],
            pitch: 'Test', about: 'Test',
            history: { by: 'week', from: '2026-11-29', end: '2026-12-29', up: [6, 6, 6, 6, 1], down: [1, 0, 0, 0, 1] },
            answer: { n: reviews(args.app), pct: 80, week: 16, ...(useLifetime ? { languageTotal: 400, play: 4.2, playSample: 18, now: 0, playersAt: TODAY.getTime() - 7200000 } : { languageSample: 4 }), langs: [{ name: 'Korean', share: 75 }, { name: 'English', share: 25 }] } });
        }
        await route.continue();
      });
      await page.goto(server.url);
      await ready(page);
      await page.click('#start');
      await forecast(page, 0);
      await page.reload();
      await page.waitForSelector('.reading #go:enabled');
      assert.equal(await text(page, 'signNum'), '0');
      await forecast(page, 100);
      await page.click('#go');
      await landed(page);
      await page.click('#freeplay');
      await page.waitForSelector('#deal:enabled');
      assert.ok(await page.isChecked('#demos'));
      assert.equal(await page.inputValue('#platform'), '');
      await page.selectOption('#platform', 'windows');
      assert.match(await text(page, 'matches'), /1 game matches/);
      assert.ok(await page.isDisabled('#deal'));
      await page.selectOption('#platform', 'linux');
      assert.match(await text(page, 'matches'), /0 games match/);
      await page.uncheck('#demos');
      assert.ok(await page.isEnabled('#deal'));
      await page.check('#demos');
      await page.selectOption('#platform', 'mac');
      assert.match(await text(page, 'matches'), /16 matching/);
      await page.selectOption('#players', 'coop');
      await page.selectOption('#genre', 'Strategy');
      await page.selectOption('#released', '30');
      await shot('filters');
      await page.click('#deal');
      const save = () => page.evaluate(() => JSON.parse(localStorage.flopcast));
      await page.waitForSelector('.reading');
      const first = (await save()).free.apps;
      await page.goBack();
      await landed(page);
      await page.goForward();
      await page.waitForSelector('.reading');
      assert.deepEqual((await save()).free.apps, first);
      assert.ok(first.every(app => Number(app) >= 800005));
      assert.equal(new Set(first.map(reviews)).size, 3);
      for (let i = 0; i < 6; i++) {
        assert.deepEqual(await page.locator('#page .demo .platforms svg').evaluateAll(nodes => nodes.map(x => x.getAttribute('aria-label'))), ['macOS']);
        assert.deepEqual(await page.locator('#page .buy:not(.demo) .platforms svg').evaluateAll(nodes => nodes.map(x => x.getAttribute('aria-label'))), ['Windows', 'macOS', 'Linux']);
        await forecast(page, reviews(first[i]));
        if (i === 1) {
          await page.reload();
          await page.waitForSelector('.reading #go:enabled');
          assert.equal(await text(page, 'signNum'), reviews(first[i]).toLocaleString('en-US'));
          assert.equal(await page.evaluate(async () => (await import('/state.js')).play.game.id), first[i]);
        }
        const purchase = page.locator('#page .buy:not(.demo) .price');
        if (useLifetime) assert.equal(await purchase.locator('button:disabled').innerText(), 'Add to Cart');
        else assert.equal(await purchase.locator('a').getAttribute('href'), 'steam://run/' + first[i]);
        await page.click('#go');
        await landed(page);
        assert.equal(await purchase.locator('a').getAttribute('href'), 'https://store.steampowered.com/app/' + first[i] + '/');
        assert.equal(await text(page, 'unit'), 'ALL TIME:');
        assert.equal(await text(page, 'mood'), '80% of');
        assert.equal(await text(page, 'rating'), await text(page, 'count') === '20' ? 'Positive' : 'Very Positive');
        if (await text(page, 'count') === '20') assert.ok(await page.isHidden('#recent'));
        else assert.equal(await text(page, 'recent'), 'RECENT: Very Positive (96% of 25)');
        assert.match(await text(page, 'languages'), name === 'free' ? /Lifetime/ : /Latest 4 reviews/);
        assert.doesNotMatch(await text(page, 'stats'), /week one/i);
        assert.equal(await page.locator('#stats .activity > div').count(), useLifetime ? 2 : 0);
        if (useLifetime) {
          assert.deepEqual(await page.locator('#stats .activity b').allTextContents(), ['4.2 hrs', '0']);
          assert.equal(await page.locator('#stats .estimates > div').count(), 2);
        }
        assert.equal(await page.locator('#verdict .links').evaluate(row => row.scrollWidth <= row.clientWidth), true);
        assert.deepEqual(await page.locator('#past .review-key span').allTextContents(), ['Positive', 'Negative']);
        if (!i) {
          await page.locator('#languages').scrollIntoViewIfNeeded();
          await shot('review-charts');
        }
        const segments = page.locator('#languages .language-bar i');
        assert.deepEqual(await segments.evaluateAll(nodes => nodes.map(n => n.style.flexGrow)), ['75', '25']);
        assert.match(await text(page, 'languages'), /Korean\s*75%/);
        if (i === 0) {
          await page.click('#daily');
          await page.waitForSelector('.home #start');
          assert.equal(await text(page, 'start'), 'Keep going');
          await page.reload();
          await ready(page);
          await page.click('#freeplay');
          await page.waitForSelector('#deal:enabled');
          assert.equal(await text(page, 'deal'), 'Resume game 2 of 6');
          await page.click('#deal');
          await page.waitForSelector('.reading');
          assert.deepEqual((await save()).free.apps, first);
        } else await page.click('#next');
      }
      await page.waitForSelector('#again');
      await page.reload();
      await page.waitForSelector('#again');
      assert.match(await text(page, 'recap'), /^600 \/ 600/);
      assert.equal(await page.locator('.roundTitle.perfect').innerText(), 'Oracle');
      assert.equal(await page.locator('.roundTitle').getAttribute('data-tier'), '5');
      await shot('recap');
      if (name === 'free') assert.equal(await page.locator('.standing').innerText(), 'You outscored 98% of players');
      else {
        assert.equal(await page.locator('.distribution').count(), 0);
        assert.equal(await page.locator('#comparison').innerText(), '');
      }
      assert.equal(await text(page, 'again'), 'Keep playing');
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: data => window.shared = data });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => window.copied = t } });
      });
      await page.click('#challengeFriend');
      await page.click('#copyResult');
      await page.click('#shareResult');
      await page.click('#closeChallenge');
      const copied = await page.evaluate(() => window.copied);
      assert.equal(await page.evaluate(() => window.shared.text), copied);
      assert.match(copied, /^Flopcast Free play 🎟️\n600\/600 · Oracle/);
      const link = new URL(copied.split('\n').at(-1));
      assert.equal(link.hash, '');
      const code = link.searchParams.get('challenge');
      const challenge = link.search;
      assert.deepEqual(decodeFree(code), { apps: first, guesses: first.map(reviews) });
      await page.click('#again');
      await page.waitForSelector('.reading');
      const state = await save();
      assert.deepEqual(state.g, [100]);
      assert.equal(state.streak, 0);
      assert.equal(state.free.filters.genre, 'Strategy');
      assert.ok(state.free.apps.every(app => !first.includes(app) && Number(app) >= 800005));
      await page.click('#freeplay');
      if (name === 'free') {
        // No genre but Strategy could fill a round, so no other is offered.
        assert.deepEqual(await page.$$eval('#genre option', all => all.map(o => o.value)), ['', 'Strategy']);
        assert.equal(await page.inputValue('#platform'), 'mac');
        await page.selectOption('#platform', '');
        await page.selectOption('#players', 'solo');
      } else {
        await page.selectOption('#genre', 'Racing');
        assert.ok(await page.isDisabled('#deal'));
      }
      await page.click('#clearFilters');
      assert.ok(await page.isEnabled('#deal'));
      // Returning a score to the original sender compares against their
      // finished six, even if they have already started their next round.
      await page.goto(server.url + '?challenge=' + encodeFree(first, Array(6).fill(0)));
      await page.waitForSelector('.recapping .duel');
      assert.match(await text(page, 'recap'), /You win/);
      // Simulate a recipient who has no history for these six games.
      await page.evaluate(() => {
        const state = JSON.parse(localStorage.flopcast);
        delete state.challenges;
        localStorage.flopcast = JSON.stringify(state);
      });
      await page.goto(server.url + challenge);
      await page.waitForSelector('#home.dare #start');
      assert.equal(await text(page, 'start'), 'Take the dare');
      assert.match(await page.locator('.dareScore').innerText(), /600/);
      await page.click('#start');
      await page.goBack();
      await page.waitForSelector('.home #home.dare #start');
      await page.goForward();
      await page.waitForSelector('.reading');
      await page.click('#gameTabs button:nth-child(3)');
      let turns = 0;
      for (const i of [2, 3, 4, 5, 0, 1]) {
        await page.waitForSelector('.reading');
        assert.equal(await page.evaluate(async () => (await import('/state.js')).play.game.id), first[i]);
        await forecast(page, 0);
        await page.click('#go');
        await landed(page);
        assert.equal(await text(page, 'theirSum'), String(++turns * 100));
        if (i === 5) {
          await page.reload();
          await landed(page);
        }
        await page.click('#next');
      }
      await page.waitForSelector('.recapping #keepPlaying');
      assert.match(await text(page, 'recap'), /Your friend wins/);
      assert.equal(await page.locator('.row .their').count(), 6);
      assert.deepEqual((await save()).free, state.free);
      assert.deepEqual((await save()).g, [100]);
      assert.equal((await save()).streak, 0);
      await page.reload();
      await page.waitForSelector('.recapping .duel');
      await page.click('#daily');
      assert.equal(await text(page, 'start'), 'Keep going');
      assert.equal(new URL(page.url()).hash, '');
      assert.equal(new URL(page.url()).searchParams.has('challenge'), false);
      await page.goto(server.url + challenge.replace(first[0], '999999999'));
      await page.waitForSelector('#home [role=alert]');
      assert.equal(await text(page, 'start'), 'Keep going');
    },
    { reducedMotion: 'reduce' },
  ]),
  [
    'day',
    async ({ page, server, shot }) => {
      let offline = true;
      const queries = [];
      await page.route('**/api/query', route => {
        const { path } = route.request().postDataJSON();
        queries.push(path);
        if (path === 'guesses:histogram') return route.fulfill({ json: {
          status: 'success', value: { bars: [2], tiers: [1, 0, 0, 0, 0, 1] }, logLines: [],
        } });
        return route.continue();
      });
      await page.route('**/api/mutation', r => (offline ? r.abort() : r.continue()));
      await page.goto(server.url);
      await ready(page);
      assert.match(await text(page, 'home'), /^Flopcast Can you tell the Steam hits from the flops\? Start the daily six Suggest a game Privacy Terms$/);
      await shot('start');
      await page.click('#start');
      for (const [i, guess] of GUESSES.entries()) {
        if (i === 0) {
          // The slider: drag it, then set the exact number.
          await page.waitForSelector('.reading #range', { state: 'attached' });
          await page.waitForTimeout(500);
          await shot('unset');
          const install = page.locator('#page .demo a');
          assert.equal(await install.getAttribute('href'), 'steam://install/5380690');
          assert.equal(await page.locator('#page .demo + .buy').count(), 1);
          assert.equal(await page.locator('#page .buy a[href^="https:"]').count(), 0);
          await install.click({ trial: true });
          await shot('demo');
          await page.locator('#folder').evaluate(folder => folder.scrollTop = 0);
          const lane = await page.locator('#grab').boundingBox(),
            knob = await page.locator('#knob').boundingBox();
          await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
          await page.mouse.down();
          await page.mouse.move(lane.x + lane.width * 0.8, knob.y + 5, { steps: 4 });
          await page.mouse.up();
          assert.match(await text(page, 'signNum'), /^\d{1,3},\d{3}$/, 'dragging the slider should set a big number');
          await shot('forecast');
        }
        await forecast(page, guess);
        assert.match(await page.locator('#page .demo a').getAttribute('href'), /^steam:\/\/install\/[1-9]\d*$/);
        await page.click('#go');
        if (i === 1) {
          // Reloading mid-launch shows the result without resubmitting.
          offline = false;
          await page.waitForSelector('.launching');
          await page.reload();
          await landed(page);
          await page.click('#next');
          continue;
        }
        if (i < 5) {
          // the last one plays in full
          await page.waitForSelector('.launching');
          await page.waitForTimeout(1200);
          await page.keyboard.press('Escape');
        }
        await landed(page);
        assert.equal(await text(page, 'pay'), '+' + POINTS[i]);
        assert.equal(await page.locator('#verdict a[href^="steam:"]').count(), 0);
        await page.waitForFunction(
          sum => document.getElementById('sum').textContent === sum,
          String(POINTS.slice(0, i + 1).reduce((a, b) => a + b)),
        );
        if (i === 0) assert.equal(await text(page, 'tier'), 'Spot on!');
        await shot('result' + (i + 1));
        if (i === 0 || i === 5) {
          assert.equal(await text(page, 'steam'), 'View on Steam ↗');
          const score = await text(page, 'sum');
          assert.equal(await text(page, 'revisit'), 'Revisit game info');
          await page.click('#revisit');
          await page.waitForSelector('.revisiting #page .reviews');
          assert.equal(await text(page, 'revisit'), 'Back to results');
          assert.equal(await page.getByRole('link', { name: 'View on Steam ↗' }).first().getAttribute('target'), '_blank');
          assert.match(await page.locator('#page .reviews').innerText(), /reviews?/);
          assert.ok(await page.isVisible('#next'));
          await page.waitForTimeout(350);
          if (await page.isVisible('#memo')) {
            const memo = await page.locator('#memo').boundingBox(), folder = await page.locator('#folder').boundingBox();
            assert.ok(memo.x >= folder.x && memo.x + memo.width <= folder.x + folder.width);
          }
          await shot('revisit' + i);
          await page.keyboard.press('Escape');
          await page.waitForSelector('#file', { state: 'hidden' });
          assert.equal(await text(page, 'sum'), score);
          assert.equal(await text(page, 'revisit'), 'Revisit game info');
          await page.click('#revisit');
        }
        await page.click('#next');
      }
      await page.waitForSelector('#recap:not([hidden])');
      const words = await text(page, 'recap');
      assert.ok(words.startsWith(`${TOTAL} / 600`), words);
      // At 350, 42 of 64 equally likely zero-or-100 combinations score lower.
      assert.equal(await page.locator('.standing').innerText(), 'You outscored 66% of players');
      assert.ok(!queries.includes('guesses:scores'));
      assert.equal(await page.locator('.distribution b').innerText().then(s => s.toLowerCase()), 'you');
      assert.doesNotMatch(words, /of 6 called/);
      assert.equal(await page.locator('#recap input').count(), 0);
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: data => window.shared = data });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => window.copied = t } });
      });
      await shot('recap');
      // The card slides from anywhere, including the scenery beside it. Mobile WebKit has no wheel.
      if (page.viewportSize().width > 700) {
        await page.locator('.ceremony').waitFor({ state: 'detached' });
        await page.locator('#recap').evaluate(e => Promise.all(e.getAnimations().map(a => a.finished)).then(() => {}));
        const cardTop = () => page.locator('#recap').evaluate(e => Math.round(e.getBoundingClientRect().top));
        const top = await cardTop();
        await page.mouse.move(8, 400);
        await page.mouse.wheel(0, 60);
        await page.waitForFunction(() => document.getElementById('results').scrollTop === 60);
        assert.equal(await cardTop(), top - 60);
      }
      const rows = page.locator('#recap .row');
      await rows.first().click();
      const details = page.locator('#details');
      const scroll = await page.locator('#results').evaluate(e => e.scrollTop);
      for (let i = 0; i < 6; i++) {
        if (i) await details.getByText('Next →').click();
        assert.equal(await details.locator('h2').innerText(), await rows.nth(i).locator('b').first().innerText());
        assert.equal(await details.locator('.detail-how .mine span').innerText(), 'You ' + GUESSES[i].toLocaleString('en-US'));
        assert.ok(await details.evaluate(e => e.scrollWidth <= e.clientWidth));
        if (!i) {
          assert.equal(await details.locator('.detail-comparison').innerText(), 'You were closer than 50% of players');
          assert.deepEqual(await details.locator('.review-key span').allTextContents(), ['Positive', 'Negative']);
          await shot('details');
        }
      }
      await page.keyboard.press('ArrowLeft');
      assert.equal(await details.locator('h2').innerText(), await rows.nth(4).locator('b').first().innerText());
      await page.goBack();
      await details.waitFor({ state: 'detached' });
      await page.goForward();
      assert.equal(await details.locator('h2').innerText(), await rows.nth(4).locator('b').first().innerText());
      await page.keyboard.press('Escape');
      await details.waitFor({ state: 'detached' });
      assert.equal(await page.locator('#results').evaluate(e => e.scrollTop), scroll);
      await page.click('#challengeFriend');
      await page.click('#copyResult');
      const dare = await page.evaluate(() => window.copied);
      assert.ok(dare.startsWith(`Flopcast #1 🎟️\n${TOTAL}/600 · Trendspotter\n`));
      assert.match(dare, /day=2026-12-29&challenge=dare-1-[a-z0-9]+$/);
      await page.click('#shareResult');
      await page.click('#closeChallenge');
      assert.equal(await page.evaluate(() => window.shared.text), dare);
      // Reading the link back gives the same guesses.
      const read = await page.evaluate(async code => (await import('/rules.js')).decode(code), dare.match(/&challenge=(dare-\S+)/)[1]);
      assert.deepEqual(read, { day: 1, name: '', guesses: GUESSES });
      assert.deepEqual(
        server.saved.map(x => x.reviews),
        GUESSES,
        'every guess should be sent once, in order, even after going offline',
      );
      await page.reload();
      await page.waitForSelector('.recapping #keepPlaying');
      assert.ok((await text(page, 'recap')).startsWith(`${TOTAL} / 600`));
      assert.ok(await page.isHidden('#home'));
      await page.click('#keepPlaying');
      await page.waitForSelector('#filters[open]');
      await page.click('#closeFilters');
      await page.click('#daily');
      await page.waitForSelector('.recapping #keepPlaying');
      await shot('return');
      // Left open past midnight, the page moves on by itself.
      await page.clock.setFixedTime(TOMORROW);
      await Promise.all([page.waitForEvent('load'), page.evaluate(() => dispatchEvent(new Event('visibilitychange')))]);
      await ready(page);
      assert.equal(await text(page, 'start'), 'Start the daily six');
      const saved = JSON.parse(await page.evaluate(() => localStorage.flopcast));
      assert.deepEqual([saved.day, saved.g, saved.streak, saved.unsent], ['2026-12-30', [], 1, []]);
      // Yesterday's link restores the duel without changing today's score.
      await page.goto(server.url + new URL(dare.split('\n').at(-1)).search);
      await page.waitForSelector('.recapping #keepPlaying');
      assert.match(await text(page, 'recap'), /A dead heat/);
      await page.click('#keepPlaying');
      await page.waitForSelector('.pastDaily.finished');
      await page.click('#closeFilters');
      await page.click('#daily');
      await ready(page);
      assert.equal(await text(page, 'start'), 'Start the daily six');
      // The preview's reset forgets the day.
      await page.evaluate(() => {
        localStorage.flopcast = localStorage.flopcast.replace('"g":[]', '"g":[5]');
      });
      await page.goto(server.url + 'reset');
      await page.waitForURL(server.url);
      await ready(page);
      assert.equal(await text(page, 'start'), 'Start the daily six');
    },
  ],
  // A friend opens a dare and wins, with reduced motion on.
  [
    'dare',
    async ({ page, server, shot }) => {
      await page.goto(server.url);
      await ready(page);
      await page.route('**/api/query', route => route.request().postDataJSON().path === 'guesses:histogram'
        ? route.fulfill({ json: { status: 'success', value: { bars: [1, 2, 1], tiers: [1, 1, 0, 1, 0, 1], human: 1, ai: 3 }, logLines: [] } })
        : route.continue());
      const challenge = await page.evaluate(async g => (await import('/rules.js')).encode(1, g, 'Ana'), GUESSES);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.shared = data.text });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => window.copied = t } });
      });
      await page.goto(server.url + '?challenge=' + challenge);
      await ready(page);
      assert.equal(await text(page, 'hTitle'), 'Can you beat Ana?');
      assert.equal(await page.locator('.dareScore').innerText(), `${TOTAL} / 600`);
      assert.equal(await page.locator('#modes').isVisible(), false);
      await shot('start');
      await page.click('#start');
      let running = 0;
      for (const [i, guess] of FRIEND.entries()) {
        await page.waitForSelector('body.reading');
        assert.equal(await text(page, 'theirSum'), String(running));
        running += POINTS[i];
        await forecast(page, guess);
        await page.click('#go');
        await landed(page);
        assert.equal(await text(page, 'theirSum'), String(running));
        assert.equal((await page.locator('#how .pal em').innerText()).trim(), '· +' + POINTS[i]);
        assert.equal((await page.locator('#how .mine em').innerText()).trim(), i ? '· +100' : '· +75');
        if (!i) await shot('result');
        assert.equal(await text(page, 'comparison'), [
          'Ana pulls ahead by 25', 'You take the lead by 75', 'You still lead by 75',
          'You extend your lead to 125', 'You extend your lead to 225', 'You still lead by 225',
        ][i]);
        await page.click('#next');
      }
      await page.waitForSelector('#recap:not([hidden])');
      assert.match(await text(page, 'recap'), new RegExp(`^You win\\. ${FRIEND_TOTAL} You Visionary to ${TOTAL} Ana Trendspotter`));
      await shot('recap');
      const phone = page.viewportSize().width === 390;
      assert.equal(await page.locator('.shareDuel').innerText(), phone ? 'Share result' : 'Copy result');
      let before;
      if (!phone) {
        await page.hover('.shareDuel');
        before = await page.locator('#copyPreview').innerText();
        await shot('preview');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#copyPreview').count(), 0);
        await page.mouse.move(0, 0);
        await page.locator('#keepPlaying').focus();
        await page.keyboard.press('Shift+Tab');
        assert.equal(await page.locator('#copyPreview').innerText(), before);
      }
      await page.click('.shareDuel');
      const reply = await page.evaluate(phone => phone ? window.shared : window.copied, phone);
      assert.ok(reply.includes(`I won! ${FRIEND_TOTAL}–${TOTAL}`));
      assert.match(reply, /&challenge=dare-1-/);
      assert.doesNotMatch(reply, /Ana|~|Can you beat me/);
      if (phone) {
        assert.equal(await page.evaluate(() => window.copied), undefined);
        await page.evaluate(() => {
          Object.defineProperty(navigator, 'share', { configurable: true, value: () => { throw new DOMException('Cancelled', 'AbortError'); } });
        });
        await page.click('.shareDuel');
        assert.equal(await page.evaluate(() => window.copied), undefined);
        await page.evaluate(() => {
          Object.defineProperty(navigator, 'share', { value: () => { throw new Error('Unavailable'); } });
        });
        await page.click('.shareDuel');
      } else assert.equal(await page.evaluate(() => window.shared), undefined);
      if (!phone) assert.equal(before, reply);
      assert.equal(await page.locator('#copyPreview').count(), 0);
      assert.ok(await page.locator('.duelFeedback').isHidden());
      assert.equal(await page.locator('.shareDuel').innerText(), 'Copied!');
      await shot('copied');
      assert.equal(await text(page, 'challengeFriend'), 'Challenge someone else');
      await page.click('#challengeFriend');
      if (!phone) {
        await page.hover('#copyResult');
        before = await page.locator('#copyPreview').innerText();
        await shot('challenge-preview');
      }
      await page.click('#copyResult');
      if (!phone) assert.equal(before, await page.evaluate(() => window.copied));
      assert.ok(await page.locator('.dareBox .note').isHidden());
      await page.click('#closeChallenge');
      assert.match(await page.evaluate(() => window.copied), /&challenge=dare-1-/);
      // Ignore a challenge for a different Daily.
      await page.evaluate(() => {
        localStorage.clear();
      });
      await page.goto(server.url + '?challenge=' + challenge.replace('dare-1-', 'dare-9-'));
      await ready(page);
      assert.match(await text(page, 'home'), /^Flopcast Can you tell the Steam hits from the flops\? Start the daily six Suggest a game Privacy Terms$/);
    },
    { reducedMotion: 'reduce' },
  ],
  // Nothing on the list of media to skip may show, on any page we have.
  [
    'skip',
    async ({ page, server }) => {
      await page.goto(server.url);
      await ready(page);
      const found = await page.evaluate(async html => {
        const [{ describe }, { Skip }] = await Promise.all([import('/about.js'), import('/skip.js')]);
        return html.map(x => {
          const e = document.createElement('div');
          e.append(...describe(x));
          return [Skip.has(x), [...e.querySelectorAll('img, video, source')].some(m => Skip.has(m.src) || Skip.has(m.poster))];
        });
      }, descriptions());
      assert.ok(
        found.some(([listed]) => listed),
        'no page here has listed media, so this checked nothing',
      );
      assert.ok(found.every(([, shown]) => !shown));
    },
  ],
];

// The fullest and emptiest launches, through the preview's shortcuts.
// Within a launch everyone must stay one size, in every frame from the first guest to the result. Only the forecast miniature scales up.
const crowds = [
  [20, 2000],
  [100, 2000],
  [300, 30000],
  [100000, 250000],
  [3000, 14],
  [50000, 1200],
  [10000, 800],
  [1200, 150],
  [300, 87],
  [600, 350],
  [800, 640],
  [5000, 5060],
  [0, 0],
  [0, 1],
  [0, 5000],
  [1, 1],
  [2, 1],
  [3, 6],
  [4, 2],
  [5, 4],
].map(([guess, count]) => [
  count === 87 ? 'in-area' : guess ? `crowd${guess}` : `lot${count}`,
  async ({ page, server, shot }) => {
    await page.goto(`${server.url}?guess=${guess}&count=${count}&show=read`);
    await page.waitForSelector('.reading #go:enabled');
    await page.evaluate(async () => {
      const { scene, camera } = await import('/world/canvas.js');
      const { Effects } = await import('/world/effects.js');
      const confetti = Effects.confetti;
      window.confettiCalls = 0;
      Effects.confetti = (...args) => {
        window.confettiCalls++;
        confetti(...args);
      };
      window.testScene = scene;
      window.sizes = new Set();
      window.projections = new Set();
      const look = () => {
        if (scene.size && scene.seats != null && document.body.matches('.reading, .launching, .landed')) {
          sizes.add(scene.size.toFixed(2));
          projections.add(camera.venueScale);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.waitForFunction(n => document.getElementById('signNum').textContent === n, guess.toLocaleString('en-US'));
    if (guess === 800) await page.evaluate(async () => {
      const { play } = await import('/state.js');
      Object.assign(play.game.facts, { pct: 97, play: 16.7, playSample: 20, now: 8, playersAt: Date.now() });
    });
    await shot('miniature');
    const launch = await page.locator('#go').boundingBox();
    await page.click('#go');
    await page.keyboard.press('ArrowRight');
    assert.equal(await text(page, 'signNum'), guess.toLocaleString('en-US'));
    await page.waitForSelector('.launching');
    if (!guess && !count) {
      await page.waitForFunction(() => window.testScene.tumbleweed != null && window.testScene.tumbleweed > innerWidth * 0.35);
      assert.equal(await text(page, 'when'), 'Now');
      await shot('empty');
    } else await page.waitForTimeout(3500);
    const scales = await page.evaluate(() => [...window.projections]);
    assert.ok(scales.length > 2 && scales.at(-1) === 1 && scales.every((s, i) => !i || s > scales[i - 1]), 'venue scale: ' + scales);
    const venue = () => page.evaluate(async () => {
      const { World } = await import('/world/world.js');
      const { camera } = await import('/world/canvas.js');
      const { x, w, top } = World.venue();
      return { x, w, top, ground: camera.g, scale: camera.venueScale };
    });
    const launched = await venue();
    const live = await page.evaluate(() => ({
      count: Number(document.querySelector('#count').textContent.replaceAll(',', '')),
      tier: Number(document.querySelector('#lamps .on')?.dataset.tier),
      matchesLamp: getComputedStyle(document.querySelector('#count')).color === getComputedStyle(document.querySelector('#lamps .on')).color,
      lit: document.querySelectorAll('#lamps .on').length,
      target: parseFloat(document.querySelector('#marquee').style.getPropertyValue('--target')),
      plate: document.querySelector('#plate').getBoundingClientRect().toJSON(),
      rail: document.querySelector('#lamps').getBoundingClientRect().toJSON(),
    }));
    assert.equal(live.tier, outcome(guess, live.count).tier);
    assert.doesNotMatch(await page.innerText('#panel'), /\bpts\b/i);
    assert.equal(live.lit, 1);
    assert.ok(live.matchesLamp);
    assert.ok(Math.abs(live.target - height(guess) * 100) < 0.001);
    assert.ok(live.plate.left >= live.rail.left - 1 && live.plate.right <= live.rail.right + 1);
    assert.ok(await page.isHidden('#mood'));
    assert.ok(await page.isVisible('#marquee'));
    await shot('launch');
    if (guess === 100000) {
      await page.waitForSelector('#lamps.beyond');
      await shot('overshoot');
    } else if (count > guess && (guess === 300 || guess === 100 || guess === 20)) {
      await page.waitForFunction(() => window.testScene.burstAt != null);
      await page.waitForTimeout(220);
      await shot('spill');
    } else if (guess === 3000) {
      await page.waitForFunction(() => window.testScene.dim > 0);
      assert.equal(await text(page, 'count'), String(count));
    } else if (guess) await page.click('#skip');
    await landed(page);
    assert.ok(await page.isEnabled('#next'));
    await page.waitForTimeout(1300);
    assert.equal(await text(page, 'count'), count.toLocaleString('en-US'));
    if (count < 10) {
      const label = count ? `${count} user review${count === 1 ? '' : 's'} – Need more user reviews to generate a score` : 'No user reviews';
      assert.equal(await text(page, 'rating'), label);
      assert.ok(await page.isHidden('#review-total'));
    }
    const result = outcome(guess, count);
    const dim = await page.evaluate(() => window.testScene.dim);
    assert.equal(dim, guess > count && result.tier < 3 ? 1 - count / guess : 0);
    assert.ok(await page.isVisible('#finalSign #marquee'));
    assert.equal(await text(page, 'finalCount'), count.toLocaleString('en-US'));
    assert.equal(await text(page, 'forecast'), guess.toLocaleString('en-US'));
    assert.equal(await page.getAttribute('#finalSign', 'data-tier'), String(result.tier));
    assert.ok(await page.isHidden('#when'));
    const board = await page.locator('#finalSign').boundingBox(), card = await page.locator('#panel').boundingBox();
    assert.ok(board.y >= 56 && (board.x + board.width <= card.x || board.y + board.height <= card.y));
    assert.equal(await page.evaluate(() => window.confettiCalls), result.tier >= 4 ? 1 : 0);
    assert.equal(await page.locator('body.miss').count(), result.pts < 30 ? 1 : 0);
    assert.equal(await page.getAttribute('body', 'data-mood'), String(result.tier));
    assert.equal(await page.evaluate(() => window.testScene.balloon), !result.low && result.tier === 0);
    assert.equal(await page.evaluate(() => window.testScene.party), result.tier >= 4);
    assert.equal(await text(page, 'tier'), result.name);
    assert.ok(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#tier')).fontSize) > parseFloat(getComputedStyle(document.querySelector('#count')).fontSize)));
    const sizes = await page.evaluate(() => [...window.sizes]);
    assert.equal(sizes.length, 1, 'people changed size: ' + sizes);
    const resultVenue = await venue();
    assert.ok(board.y + board.height <= resultVenue.top, 'marquee covers venue');
    assert.equal(resultVenue.scale, 1);
    assert.equal(resultVenue.w, launched.w, 'venue resized on reveal');
    assert.ok(resultVenue.x >= 0 && resultVenue.x + resultVenue.w <= page.viewportSize().width);
    if (page.viewportSize().width >= 700) assert.ok(resultVenue.x + resultVenue.w <= card.x);
    else assert.ok(resultVenue.ground <= card.y);
    if (page.viewportSize().width >= 700) {
      const next = await page.locator('#next').boundingBox();
      const x = launch.x + launch.width / 2, y = launch.y + launch.height / 2;
      assert.ok(x >= next.x && x <= next.x + next.width && y >= next.y && y <= next.y + next.height, 'Next moved away from Launch');
    }
    await shot('result');
    if (guess === 600) {
      const seating = await page.evaluate(async () => {
        const { planSeats } = await import('/world/seats.js');
        const plan = planSeats(600, 480, 160);
        const { order, rank, X, Y, w, rows, cols, py } = plan;
        const distance = seats => seats.reduce((sum, i) =>
          sum + Math.hypot(X[i] / w, (Y[i] / py - .5) / rows + .43), 0) / seats.length;
        const contiguous = order.filter((i, j) => j && Math.abs(i - order[j - 1]) === 1 &&
          Math.floor(i / cols) === Math.floor(order[j - 1] / cols)).length;
        planSeats(10, 200, 80);
        const rebuilt = planSeats(600, 480, 160);
        return {
          stable: order.every((seat, i) => rank[seat] === i && rebuilt.order[i] === seat),
          centered: distance(order.slice(0, 100)) < distance(order.slice(-100)) * .6,
          adjacent: contiguous / order.length,
        };
      });
      assert.ok(seating.stable && seating.centered && seating.adjacent > .35, JSON.stringify(seating));
    }
  },
]);

const results = await Promise.allSettled(Object.entries(SIZES).map(([size, setup]) => checkSize(size, setup)));
const failed = results.filter(r => r.status === 'rejected');
for (const { reason } of failed) console.error('✗ ' + reason.message + '\n');
console.log(`${failed.length ? 'Failed' : 'All good'} in ${((Date.now() - began) / 1000).toFixed(0)}s. Screenshots: ${shots}`);
process.exit(failed.length ? 1 : 0);
