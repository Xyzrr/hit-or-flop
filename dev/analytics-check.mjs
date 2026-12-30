// Local only. Neither previews nor this test report to a real project.
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { start } from './server.mjs';

const server = await start({ port: 0, exact: true });
const config = {
  analytics: { endpoint: '/i/v0/e/' },
  capturePerformance: { network_timing: true, web_vitals: false },
  sessionRecording: {
    endpoint: '/s/',
    consoleLogRecordingEnabled: true,
    recordCanvas: false,
    recorderVersion: 'v2',
    scriptConfig: { script: 'posthog-recorder' },
    version: 1,
  },
  supportedCompression: ['gzip-js'],
};
async function run(engine, mode) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({
      userAgent: devices['iPhone 13'].userAgent,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const events = [],
      requests = [],
      errors = [];
    page.setDefaultTimeout(12000);
    await page.route('**/ph-sdk.js', r => r.fulfill({ path: 'node_modules/posthog-js/dist/module.js' }));
    await page.route('**/ph-recorder.js', r => r.fulfill({ path: 'node_modules/posthog-js/dist/posthog-recorder.js' }));
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.text().includes('PostHog')) console.log(m.text().slice(0, 180));
    });
    // PostHog filters automated browsers by default. Override only in this local test.
    await page.route('**/analytics.js', async r => {
      const response = await r.fetch();
      await r.fulfill({
        response,
        body: (await response.text())
          .replace('ph.init(token, {', 'ph.init(token, { opt_out_useragent_filter: true,')
          .replace('captureCanvas: {', 'compress_events: false, captureCanvas: {'),
      });
    });
    await page.route('**/config.js', r =>
      r.fulfill({
        contentType: 'text/javascript',
        body: "const CONVEX_URL=location.origin,FLOPCAST_ANALYTICS='phc_testFlopcast'",
      }),
    );
    await page.route('https://*.posthog.com/**', async route => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      requests.push(path);
      const headers = {
        'access-control-allow-origin': server.url.slice(0, -1),
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'POST, GET, OPTIONS',
        'access-control-allow-headers': '*',
      };
      const buf = req.postDataBuffer();
      if (buf) {
        const body = (buf[0] === 31 ? gunzipSync(buf) : buf).toString();
        try {
          const parsed = JSON.parse(body);
          events.push(...[parsed.batch ?? parsed].flat());
        } catch {
          console.log('parse', body.slice(0, 80));
        }
      }
      await route.fulfill({ headers, json: path.endsWith('/config') ? config : { status: 1 } });
    });
    await page.addInitScript(() => {
      AudioNode.prototype.connect = function (target) {
        return target;
      };
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
    });
    await page.route('**/data.js', async r => {
      const response = await r.fetch();
      await r.fulfill({
        response,
        body: (await response.text()).replace('const d = new Date();', "const d = new Date('2026-12-29T15:00:00');"),
      });
    });
    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#start:visible');
    await page.waitForSelector('#opening', { state: 'detached' });
    assert.equal(requests.length, 0);
    if (mode === 'funnel') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.click('#legal [aria-controls=analyticsChoices]');
      await page.check('#allowStats');
      await page.check('#allowReplay');
      await page.click('#analyticsChoices button[value=save]');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#opening', { state: 'detached' });
      await page.click('#start');
      for (let i = 0; i < 6; i++) {
        await page.waitForSelector('.reading #sign');
        if (!i) {
          const video = page.locator('#page video').first();
          await video.dispatchEvent('playing');
          await video.dispatchEvent('playing');
        }
        await page.click('#sign');
        await page.fill('#exactIn', '42');
        await page.click('#exact .go');
        await page.click('#go');
        await page.click('.landed #next');
      }
      await page.click('#challengeFriend');
      await page.click('#copyResult');
      await page.click('#closeChallenge');
      await page.waitForTimeout(3700);
      const matching = name => events.filter(e => e.event === name);
      console.log(
        'funnel',
        events.map(e => e.event),
      );
      for (const event of ['trailer_played', 'round_completed', 'recap_viewed', 'share_opened', 'result_shared'])
        assert.equal(matching(event).length, 1, event);
      assert.equal(matching('guess_submitted').length, 6);
      assert.equal(matching('guess_submitted')[0].properties.watched_trailer, true);
      const recapTitle = await page.locator('#recap h1').innerText();
      const replayData = JSON.stringify(matching('$snapshot').flatMap(e => e.properties.$snapshot_data));
      assert.ok(replayData.includes('Challenge a friend'));
      assert.ok(replayData.includes(recapTitle.split(' ')[0]));
      const id = matching('game_opened').at(-1).properties.distinct_id;
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#recap:visible');
      await page.waitForTimeout(3600);
      assert.ok(matching('game_opened').length >= 2);
      assert.ok(matching('game_opened').every(e => e.properties.distinct_id === id));
      assert.equal(matching('round_completed').length, 1);
      await page.click('#recap [aria-controls=analyticsChoices]');
      await page.click('#analyticsChoices button[value=no]');
      await page.waitForSelector('#recap:visible');
      await page.waitForTimeout(500);
      const before = requests.length;
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#recap:visible');
      await page.waitForTimeout(3500);
      assert.equal(requests.length, before);
      assert.deepEqual(errors, []);
      await page.click('#recap [aria-controls=analyticsChoices]');
      await page.check('#allowStats');
      await page.click('#analyticsChoices button[value=save]');
      await page.waitForTimeout(3600);
      assert.notEqual(matching('game_opened').at(-1).properties.distinct_id, id);
      console.log('Guest return, withdrawal and re-consent passed');
      return;
    }
    if (engine === webkit && mode === 'stats+replay') await page.screenshot({ path: '.preview/analytics-home.png' });
    await page.click('#legal [aria-controls=analyticsChoices]');
    assert.ok(!(await page.isChecked('#allowStats')) && !(await page.isChecked('#allowReplay')));
    if (engine === webkit && mode === 'stats+replay') await page.screenshot({ path: '.preview/analytics-options.png' });
    if (mode.includes('stats')) await page.check('#allowStats');
    if (mode.includes('replay')) await page.check('#allowReplay');
    await page.click('#analyticsChoices button[value=save]');
    await page.waitForTimeout(1200);
    await page.click('#start');
    await page.waitForSelector('.reading #sign');
    await page.click('#sign');
    await page.fill('#exactIn', '300');
    await page.click('#exact .go');
    await page.click('#go');
    await page.waitForSelector('.launching #skip');
    const perf = await page.evaluate(async () => {
      const deltas = [];
      let last = performance.now(),
        start = last;
      while (last - start < 3500) {
        await new Promise(requestAnimationFrame);
        const t = performance.now();
        deltas.push(t - last);
        last = t;
      }
      deltas.sort((a, b) => a - b);
      return {
        fps: Math.round((deltas.length * 1000) / (last - start)),
        p95: Math.round(deltas[Math.floor(deltas.length * 0.95)]),
        canvases: [...document.querySelectorAll('body>canvas')].map(c => [c.id, c.toDataURL().length]),
      };
    });
    if (await page.isVisible('#skip')) await page.click('#skip');
    await page.waitForSelector('.landed #next');
    await page.click('#revisit');
    await page.evaluate(() => console.info('synthetic-console-check'));
    await page.waitForTimeout(4800);
    const snapshots = events.filter(e => e.event === '$snapshot');
    const data = snapshots.flatMap(e => e.properties.$snapshot_data);
    const frames = data.filter(d => d?.data?.source === 9 && d.data.commands.some(c => c.property === 'drawImage'));
    const names = events.map(e => e.event);
    console.log(engine.name(), mode, perf, frames.length, 'canvas frames', names);
    assert.deepEqual(errors, []);
    if (mode === 'none') assert.equal(requests.length, 0);
    if (mode.includes('stats')) {
      for (const event of ['game_opened', 'round_started', 'game_viewed', 'guess_submitted', 'reveal_viewed', 'game_revisited']) {
        assert.equal(names.filter(n => n === event).length, 1, event);
      }
      const guess = events.find(e => e.event === 'guess_submitted').properties;
      assert.equal(guess.guess, 300);
      assert.ok(guess.investigation_ms > 0);
      assert.match(guess.distinct_id, /^guest-/);
    } else assert.ok(names.every(n => n === '$snapshot'));
    if (mode.includes('replay')) {
      assert.ok(frames.length > 1);
      const recording = JSON.stringify(data);
      assert.ok(recording.includes('synthetic-console-check'));
      assert.ok(recording.includes('Can you tell the Steam hits from the flops?'), 'plain home description');
      assert.ok(recording.includes('"textContent":"Flopcast"'), 'plain heading');
      assert.ok(recording.includes('Revisit game info'), 'plain result text');
      assert.ok(
        data.some(d => d?.data?.source === 5 && d.data.text === '300'),
        'plain exact guess',
      );
      console.log('Verified replay text, input value and console');
    } else assert.equal(snapshots.length, 0);
  } finally {
    await browser.close();
  }
}
try {
  await run(chromium, 'funnel');
  for (const mode of ['none', 'stats+replay']) {
    for (const engine of [chromium, webkit]) await run(engine, mode);
  }
  await Promise.all([run(chromium, 'stats'), run(webkit, 'replay')]);
} finally {
  server.close();
}
