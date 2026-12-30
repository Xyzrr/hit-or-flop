#!/usr/bin/env node
// Plays the whole game in muted, hidden browsers at desktop and phone sizes, and fails if anything is off.
//   npm run check          everything
//   npm run check quick    without the crowds
// It uses the preview's saved games and its own server, so nothing reaches the live site. Screenshots go in .preview/shots/.
import { chromium, webkit } from 'playwright';
import { mkdirSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { start, dayCounts, descriptions } from './server.mjs';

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
    page.setDefaultTimeout(25000);
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/Failed to load resource|access control checks/.test(m.text())) problems.push(m.text());
    });
    const shot = label => page.screenshot({ path: `${shots}${size}-${name}-${label}.png` });
    try {
      await page.clock.setFixedTime(TODAY);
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
    await Promise.all([...stories, ...(quick ? [] : crowds)].map(args => story(...args)));
  } finally {
    await browser.close();
  }
}

const text = (page, id) => page.evaluate(id => document.getElementById(id).innerText.replace(/\s+/g, ' ').trim(), id);
const ready = page =>
  page.waitForFunction(() => {
    const b = document.getElementById('start');
    return !b.hidden && b.textContent;
  });
async function forecast(page, guess) {
  await page.waitForSelector('.reading #range', { state: 'attached' });
  await page.evaluate(() => document.getElementById('exact').showModal());
  await page.fill('#exactIn', String(guess));
  await page.click('#exact .go');
  await page.waitForFunction(n => document.getElementById('signNum').textContent === n, guess.toLocaleString('en-US'));
}
const landed = page => page.waitForSelector('.landed #next');

const stories = [
  [
    'day',
    async ({ page, server, shot }) => {
      let offline = true;
      await page.route('**/api/mutation', r => (offline ? r.abort() : r.continue()));
      await page.goto(server.url);
      await ready(page);
      assert.match(await text(page, 'home'), /^Flopcast Start$/);
      await shot('start');
      await page.click('#start');
      for (const [i, guess] of GUESSES.entries()) {
        if (i === 0) {
          // The slider: drag it, then set the exact number.
          await page.waitForSelector('.reading #range', { state: 'attached' });
          await page.waitForTimeout(500);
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
        await page.click('#go');
        if (i === 1) {
          // Leaving in the middle of a launch keeps the guess and moves on to the next game.
          offline = false;
          await page.waitForSelector('.launching');
          await page.reload();
          await ready(page);
          assert.equal(await text(page, 'start'), 'Keep going');
          await page.click('#start');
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
        await page.waitForFunction(
          sum => document.getElementById('sum').textContent === sum,
          String(POINTS.slice(0, i + 1).reduce((a, b) => a + b)),
        );
        await shot('result' + (i + 1));
        await page.click('#next');
      }
      await page.waitForSelector('#recap:not([hidden])');
      const words = await text(page, 'recap');
      assert.ok(words.startsWith(`${TOTAL} / 600`), words);
      await page.click('.dareBox .go');
      await page.fill('#dareName', 'Ana');
      await shot('recap');
      const dare = await page.textContent('.note');
      assert.match(dare, new RegExp(`Flopcast: ${TOTAL}/600`));
      // Reading the link back gives the same guesses.
      const read = await page.evaluate(async hash => (await import('/rules.js')).decode(hash), dare.match(/#\S+/)[0]);
      assert.deepEqual(read, { day: 1, name: 'Ana', guesses: GUESSES });
      assert.deepEqual(
        server.saved.map(x => x.reviews),
        GUESSES,
        'every guess should be sent once, in order, even after going offline',
      );
      // Left open past midnight, the page moves on by itself.
      await page.clock.setFixedTime(TOMORROW);
      await Promise.all([page.waitForEvent('load'), page.evaluate(() => dispatchEvent(new Event('visibilitychange')))]);
      await ready(page);
      assert.equal(await text(page, 'start'), 'Start');
      const saved = JSON.parse(await page.evaluate(() => localStorage.flopcast));
      assert.deepEqual([saved.day, saved.g, saved.streak, saved.unsent], ['2026-12-30', [], 1, []]);
      // The preview's reset forgets the day.
      await page.evaluate(() => {
        localStorage.flopcast = localStorage.flopcast.replace('"g":[]', '"g":[5]');
      });
      await page.goto(server.url + 'reset');
      await page.waitForURL(server.url);
      await ready(page);
      assert.equal(await text(page, 'start'), 'Start');
    },
  ],
  // A friend opens a dare and wins, with reduced motion on.
  [
    'dare',
    async ({ page, server, shot }) => {
      await page.goto(server.url);
      await ready(page);
      const hash = await page.evaluate(async g => '#' + (await import('/rules.js')).encode(1, g, 'Ana'), GUESSES);
      await page.goto(server.url + '?' + hash);
      await ready(page);
      assert.match(await text(page, 'home'), new RegExp(`Ana scored ${TOTAL}`));
      await shot('start');
      await page.click('#start');
      for (const guess of FRIEND) {
        await forecast(page, guess);
        await page.click('#go');
        await landed(page);
        await page.click('#next');
      }
      await page.waitForSelector('#recap:not([hidden])');
      assert.match(await text(page, 'recap'), new RegExp(`^You win\\. ${FRIEND_TOTAL} You to ${TOTAL} Ana`));
      await shot('recap');
      // Another day's dare just opens the game.
      await page.evaluate(() => {
        localStorage.clear();
      });
      await page.goto(server.url + '?old' + hash.replace('dare-1-', 'dare-9-'));
      await ready(page);
      assert.match(await text(page, 'home'), /^Flopcast Start$/);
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
// Within a launch everyone must stay one size, in every frame from the first guest to the result. Only the camera may zoom, and it moves everything.
const crowds = [
  [20, 2000],
  [300, 30000],
  [100000, 250000],
  [3000, 14],
  [0, 40],
].map(([guess, count]) => [
  `crowd${guess}`,
  async ({ page, server, shot }) => {
    await page.goto(`${server.url}?guess=${guess}&count=${count}&show=launch`);
    await page.waitForSelector('.launching');
    await page.waitForTimeout(1100); // the camera is still arriving
    await page.evaluate(async () => {
      const { scene } = await import('/world/canvas.js');
      window.sizes = new Set();
      const look = () => {
        sizes.add(scene.size.toFixed(2));
        requestAnimationFrame(look);
      };
      look();
    });
    await page.waitForTimeout(2400);
    await shot('launch');
    await page.keyboard.press('Escape');
    await landed(page);
    assert.ok(await page.isEnabled('#next'));
    await page.waitForTimeout(1300);
    assert.equal(await text(page, 'count'), count.toLocaleString('en-US'));
    const sizes = await page.evaluate(() => [...window.sizes]),
      zoom = await page.evaluate(async () => (await import('/world/canvas.js')).camera.z);
    assert.equal(sizes.length, 1, 'people changed size: ' + sizes);
    assert.ok(guess > count ? zoom > 1.5 : zoom === 1, 'zoom: ' + zoom);
    await shot('result');
  },
]);

const results = await Promise.allSettled(Object.entries(SIZES).map(([size, setup]) => checkSize(size, setup)));
const failed = results.filter(r => r.status === 'rejected');
for (const { reason } of failed) console.error('✗ ' + reason.message + '\n');
console.log(`${failed.length ? 'Failed' : 'All good'} in ${((Date.now() - began) / 1000).toFixed(0)}s. Screenshots: ${shots}`);
process.exit(failed.length ? 1 : 0);
