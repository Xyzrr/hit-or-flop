import { expect, test } from 'vitest';
import { chromium, type Page } from 'playwright';
import { start } from './server.mjs';
import { readSave } from '../site/save.js';

const apps = ['1', '2', '3', '4', '5', '6'];

test('recover damaged slots without shifting guesses or dropping unrelated history', () => {
  const history = { '2026-12-01': [0, 12, 200, 999, 5000, 100000] };
  const save = readSave(JSON.stringify({
    g: [0, 12, null, 5], history, free: { filters: 'bad' }, unsent: {}, exact: 1,
    challenges: { [apps.join('.')]: [0, 1, 2, 3, 4, 5, 6] },
  }));
  expect(save.g).toEqual([0, 12]);
  expect(save.history).toEqual(history);
  expect(save.free).toBeNull();
  expect(save.unsent).toEqual([]);
  expect(save.exact).toEqual([]);
  expect(save.challenges[apps.join('.')]).toEqual([0, 1, 2, 3, 4, 5]);
  expect(readSave('{').g).toEqual([]);
  expect(readSave(JSON.stringify({ free: { apps, filters: { mac: true }, g: [0] } })).free)
    .toMatchObject({ apps, filters: { platform: 'mac' }, g: [0] });
});

async function launch(page: Page, guess: number) {
  await page.click('#sign');
  await page.fill('#exactIn', String(guess));
  await page.click('#exact .go');
  await page.click('#go:enabled');
}

test('a stale tab cannot replace a newer Daily or submit its own conflicting guess', async () => {
  const server = await start({ port: 0, exact: true }), browser = await chromium.launch();
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const a = await context.newPage(), b = await context.newPage();
    for (const page of [a, b]) {
      await page.clock.setFixedTime(new Date('2026-12-29T12:00:00'));
      await page.goto(server.url);
      await page.click('#start');
    }
    await launch(a, 0);
    await a.click('#next');
    await launch(a, 23);
    await a.waitForSelector('.landed');
    await Promise.all([b.waitForEvent('load'), launch(b, 1000)]);
    await b.waitForSelector('#start');
    expect(await b.evaluate(() => JSON.parse(localStorage.flopcast).g)).toEqual([0, 23]);
    expect(server.saved.some(g => g.reviews === 1000)).toBe(false);
    await b.click('#start');
    expect(await b.locator('#gameTabs [aria-current]').ariaSnapshot()).toContain('Game 3,');
  } finally { await browser.close(); server.close(); }
}, 15000);

test('retry a missing answer, play without metadata, rotate and finish the reveal', async () => {
  const server = await start({ port: 0, exact: true }), browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 568, height: 320 } });
    page.setDefaultTimeout(5000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-12-29T12:00:00'));
    let broken = true;
    await page.route('**/api/query', async route => {
      if (route.request().postDataJSON().path !== 'games:page') return route.continue();
      const value = { answer: broken ? {} : { n: 5, langs: [null] }, history: { up: [1] },
        genres: null, shots: [null], features: [null], marketing: 'Demo at launch.' };
      await route.fulfill({ json: { status: 'success', value, logLines: [] } });
    });
    await page.goto(server.url);
    await page.getByRole('button', { name: 'Try again' }).click({ trial: true });
    broken = false;
    await page.click('#start');
    await page.getByRole('button', { name: 'Start the daily six' }).click();
    for (const [width, height] of [[568, 320], [375, 667], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const folder = document.getElementById('folder')!.getBoundingClientRect();
        const memo = document.getElementById('memo')!.getBoundingClientRect();
        const go = document.getElementById('go')!.getBoundingClientRect();
        return folder.height > 150 && memo.top >= folder.top && memo.bottom <= folder.bottom &&
          go.bottom <= innerHeight && go.right <= innerWidth && go.top > 0;
      });
    }
    await launch(page, 0);
    await page.click('#next');
    await page.waitForSelector('.reading');
    expect(errors).toEqual([]);
  } finally { await browser.close(); server.close(); }
}, 15000);

test('switching files preserves drafts, scores by game and wraps to the last unanswered game', async () => {
  const server = await start({ port: 0, exact: true }), browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 800 } });
    page.setDefaultTimeout(5000);
    // Pin the lineup without mocking the browser's navigation timing on reload.
    await page.route('**/data.js', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace('const d = new Date();', "const d = new Date('2026-12-29T12:00:00');") });
    });
    await page.goto(server.url);
    await page.click('#start');
    const tabs = page.locator('#gameTabs button');
    const save = () => page.evaluate(() => JSON.parse(localStorage.flopcast));
    await page.click('#sign');
    await page.fill('#exactIn', '0');
    await page.click('#exact .go');
    await page.waitForSelector('#go:enabled');
    await page.locator('#folder').evaluate(el => el.scrollTop = 180);
    for (let i = 1; i < 6; i++) await tabs.nth(i).click();
    expect(await tabs.allInnerTexts()).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(await page.locator('#gameTabs button[aria-label$=", unanswered"]').count()).toBe(6);
    expect(await page.locator('#gameTabs [data-tier]').count()).toBe(0);
    expect(await page.isDisabled('#go')).toBe(true);
    expect((await save()).g).toEqual([]);
    await launch(page, 47);
    await page.waitForSelector('.landed');
    const tier = await page.locator('#score').getAttribute('data-tier');
    expect((await save()).g).toEqual([null,null,null,null,null,47]);
    expect(await page.innerText('#next')).toBe('Next game');
    await page.reload();
    await page.waitForSelector('.landed');
    await page.click('#next');
    expect(await tabs.first().getAttribute('aria-current')).toBe('step');
    expect(await tabs.nth(5).getAttribute('data-tier')).toBe(tier);
    expect(await page.innerText('#signNum')).toBe('0');
    expect(await page.locator('#folder').evaluate(el => el.scrollTop)).toBe(180);
    await tabs.nth(4).focus();
    await page.keyboard.press('Tab');
    expect(await tabs.nth(5).locator('.gamePreview').isVisible()).toBe(true);
    expect(await tabs.nth(5).locator('.gamePreview b').innerText()).toMatch(/^\+\d+ pts$/);
    await page.keyboard.press('Enter');
    expect(await tabs.first().getAttribute('aria-current')).toBe('step');
    await tabs.nth(1).click();
    for (const n of [11,22,33,44]) {
      await launch(page,n);
      await page.waitForSelector('.landed');
      expect(await page.innerText('#next')).toBe('Next game');
      await page.click('#next');
    }
    expect((await save()).streak).toBe(0);
    expect(await tabs.first().getAttribute('aria-current')).toBe('step');
    await page.click('#go');
    await page.waitForSelector('.landed');
    expect(await page.innerText('#next')).toBe('See your score');
    await page.click('#next');
    await page.waitForSelector('.recapping');
    expect((await save()).g).toEqual([0,11,22,33,44,47]);
    expect((await save()).streak).toBe(1);
    expect(await page.locator('.row .nums i').allTextContents()).toEqual(['0','11','22','33','44','47']);
  } finally { await browser.close(); server.close(); }
}, 25000);
