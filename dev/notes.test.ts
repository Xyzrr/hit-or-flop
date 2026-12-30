import { expect, test } from 'vitest';
import { chromium } from 'playwright';
import { start } from './server.mjs';

const LONG = "Demo 20 months before launch. Published by Doug Veira Dev, which also has Emin's journey (3 reviews) and Amarela (1). The first of four Steam news posts before launch came a year ahead. We found no earlier Steam games from the developer.";
const SHORT = 'Demo at launch.';
const PAIR = 'Demo a month before launch. The developer had released two earlier games. The most reviewed, Kidnapped, had about 220 reviews.';

test('phone notes lead with past review counts, open on demand and start closed for each game', async () => {
  const browser = await chromium.launch(), server = await start({ port: 0, exact: true });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 667 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    await page.route('**/api/**', async route => {
      const { path, args } = route.request().postDataJSON();
      const games = Array.from({ length: 6 }, (_, i) => ({ app: String(i + 1), name: 'Game ' + (i + 1), art: '', price: 5 }));
      const notes = [LONG, SHORT, PAIR, LONG, LONG, LONG];
      const value = path === 'daily:get' ? { day: args[0].day, number: 1, games } : path === 'games:page' ?
        { app: args[0].app, answer: { n: 100, pct: 80, langs: [] }, genres: [], shots: [], marketing: notes[args[0].app - 1] } : null;
      await route.fulfill({ json: { status: 'success', value, logLines: [] } });
    });
    const more = page.locator('#memoMore'), height = async () => (await page.locator('#memo').boundingBox())!.height;
    const next = async () => {
      await page.click('#sign');
      await page.fill('#exactIn', '100');
      await page.click('#exact .go');
      await page.click('#go');
      await page.locator('.landed #next').click();
      await page.waitForSelector('.reading #memo');
    };
    await page.goto(server.url);
    await page.locator('#start').click();
    expect(await page.locator('#memoText').textContent()).toMatch(/^Published by Doug Veira Dev.*\(1\)\. Demo 20 months/);
    expect(await page.locator('#memo h2').textContent()).toBe('Behind the game');
    const closed = await height();
    expect(closed).toBeLessThan(100);
    await page.locator('#memoText').click(); // anywhere on the note works
    expect(await more.innerText()).toBe('Less');
    expect(await height()).toBeGreaterThan(closed + 40);
    await more.press('Enter');
    expect(await more.getAttribute('aria-expanded')).toBe('false');
    expect(await height()).toBe(closed);
    await more.click();
    await next();
    expect(await more.isVisible()).toBe(false); // it already fits
    await next();
    expect(await more.innerText()).toBe('More');
    expect(await page.locator('#memoText').textContent()).toBe('The developer had released two earlier games. The most reviewed, Kidnapped, had about 220 reviews. Demo a month before launch.');
    await page.setViewportSize({ width: 1200, height: 800 });
    await expect.poll(() => more.isVisible()).toBe(false);
    expect(await page.locator('#memoText').evaluate(p => p.scrollHeight <= p.clientHeight + 1)).toBe(true);
  } finally { server.close(); await browser.close(); }
}, 25000);
