import { expect, test } from 'vitest';
import { chromium } from 'playwright';
import { start } from './server.mjs';
import { pack, GENRES } from '../convex/catalog';

test('signed-in Free play avoids the other device’s six and works when sync fails', async () => {
  const server = await start({ port: 0 });
  const browser = await chromium.launch();
  const games = Array.from({ length: 12 }, (_, i) => ({
    app: String(800000 + i), name: 'Sample ' + i, art: '', price: 5, solo: true, coop: false,
    mac: false, demo: ['windows'], genres: ['Action'], os: ['windows'], out: 'Dec 1, 2026',
    n: [20, 500, 5000][i % 3], order: i,
  }));
  const history: string[] = [];
  async function deal(session: string, offline = false) {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.addInitScript(session => {
      localStorage.flopcastAccount = JSON.stringify({ id: 'test', session });
    }, session);
    await page.route('**/*', async route => {
      const request = route.request();
      if (!request.url().startsWith(server.url)) return route.abort();
      if (request.method() !== 'POST') return route.continue();
      const { path, args: [args] } = request.postDataJSON();
      const success = (value: unknown) => route.fulfill({ json: { status: 'success', value, logLines: [] } });
      if (path === 'social:syncFree') {
        expect(args.session).toBe(session);
        if (offline) return success(null);
        if (args.dealt) history.push(...args.dealt);
        return success(history.join(','));
      }
      if (path.startsWith('social:')) return route.abort();
      if (path === 'games:catalog') return success({ genres: GENRES, rows: games.map(pack).join(';') });
      const game = games.find(g => g.app === args.app);
      if (game && path === 'games:page') return success({ ...game, game, demo: '123', dev: 'Example', pub: 'Publisher', pitch: 'Test game', shots: [], features: [], answer: { n: game.n, pct: 80, langs: [] } });
      if (game && path === 'guesses:histogram') return success(null);
      return route.continue();
    });
    await page.goto(server.url);
    await page.click('#freeplay');
    await page.click('#deal:enabled');
    await page.waitForSelector('.reading #range');
    return page.evaluate(() => JSON.parse(localStorage['flopcast.test']).free.apps);
  }
  try {
    const first = await deal('laptop');
    await expect.poll(() => history.length).toBe(6);
    const second = await deal('phone');
    expect(new Set([...first, ...second]).size).toBe(12);
    expect(await deal('tablet', true)).toHaveLength(6);
  } finally {
    await browser.close();
    server.close();
  }
}, 30000);
