// Local only. Neither previews nor this test report to a real project.
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { start } from './server.mjs';

const server = await start({ port: 0, exact: true });
const config = {
  autocapture_opt_out: false,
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
      if (path.endsWith('.js')) {
        const file = path.split('/').pop();
        return route.fulfill({ path: 'node_modules/posthog-js/dist/' + file, contentType: 'application/javascript',
          headers: { 'access-control-allow-origin': '*' } });
      }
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
    if (mode === 'funnel') await page.emulateMedia({ reducedMotion: 'reduce' });
    const signal = mode === 'gpc' || mode === 'dnt';
    if (signal || mode === 'legacy') {
      await page.addInitScript(mode => {
        if (mode === 'gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
        if (mode === 'dnt') Object.defineProperty(navigator, 'doNotTrack', { value: '1' });
        localStorage.setItem('flopcast.analytics.v1', JSON.stringify({ analytics: true, replay: mode !== 'legacy', id: 'old' }));
      }, mode);
      await page.goto(server.url + 'privacy');
      await page.waitForSelector('#preferences:visible');
      assert.equal(await page.isChecked('#allowStats'), !signal);
      assert.equal(await page.isChecked('#allowReplay'), false);
      assert.equal(await page.isDisabled('#preferences button'), signal);
      assert.equal(requests.length, 0);
      if (!signal) return;
    }
    async function preferences(source, stats, replay) {
      if (source) await page.click(source + ' a[href="/privacy"]');
      else await page.goto(server.url + 'privacy');
      await page.waitForSelector('#preferences:visible');
      if (!source) {
        assert.equal(await page.isChecked('#allowStats'), true);
        assert.equal(await page.isChecked('#allowReplay'), true);
      }
      await page.setChecked('#allowStats', stats);
      await page.setChecked('#allowReplay', replay);
      await page.click('#preferences button');
      await page.waitForSelector('#preferences output:visible');
      await page.click('nav a[href="/"]');
      await page.waitForSelector('#opening', { state: 'detached' });
      await page.waitForSelector((source || '#legal') + ':visible');
    }
    if (signal || mode === 'funnel') {
      await page.goto(server.url + '?utm_source=creator&utm_campaign=launch&utm_medium=video', {
        waitUntil: 'domcontentloaded', referer: 'https://example.org/private?token=testsecret',
      });
      await page.waitForSelector('#start:visible');
      await page.waitForSelector('#opening', { state: 'detached' });
      if (signal) {
        await page.waitForTimeout(900);
        assert.equal(requests.length, 0);
        return;
      }
      const defaults = await page.evaluate(() => JSON.parse(localStorage.getItem('flopcast.analytics.v1')));
      assert.deepEqual(defaults, { analytics: true, replay: true, id: defaults.id });
      assert.ok(defaults.id);
    } else {
      await preferences(null, mode.includes('stats'), mode.includes('replay'));
      if (mode === 'none') {
        await preferences('#legal', false, false);
        assert.equal(requests.length, 1);
        assert.equal(events.length, 1);
        assert.equal(events[0].event, 'replay_opted_out');
        assert.deepEqual(events[0].properties, { distinct_id: 'replay-opt-outs', $process_person_profile: false, $geoip_disable: true, $ip: null });
        requests.length = events.length = 0;
      }
    }
    if (mode === 'funnel') {
      await page.click('#start');
      for (let i = 0; i < 6; i++) {
        await page.waitForSelector('.reading #sign');
        if (!i) {
          const video = page.locator('#page video').first();
          await video.dispatchEvent('playing');
          await video.dispatchEvent('playing');
          await page.click('#gameTabs button:nth-child(6)');
        }
        await page.click('#sign');
        await page.fill('#exactIn', '42');
        await page.click('#exact .go');
        await page.click('#go');
        await page.click('.landed #next');
      }
      await page.click('#challengeFriend');
      // Create a guest via the real share dialog, with a local registration response.
      await page.route('**/api/mutation', route => {
        if (route.request().postDataJSON().path !== 'social:register') return route.continue();
        return route.fulfill({ json: { status: 'success', value: null, logLines: [] } });
      });
      await page.check('#withInvite');
      await page.getByPlaceholder('Your display name').fill('Test Guest');
      await page.locator('.inviteOption .primary').click();
      await page.click('#copyResult');
      await page.click('#closeChallenge');
      await page.waitForTimeout(3700);
      const matching = name => events.filter(e => e.event === name);
      console.log(
        'funnel',
        events.map(e => e.event),
      );
      for (const event of ['round_started', 'trailer_played', 'round_completed', 'recap_viewed', 'share_opened', 'result_shared'])
        assert.equal(matching(event).length, 1, event);
      assert.equal(matching('guess_submitted').length, 6);
      assert.deepEqual(matching('guess_submitted').map(e => e.properties.turn), [6, 1, 2, 3, 4, 5]);
      assert.equal(matching('guess_submitted')[1].properties.watched_trailer, true);
      const completed = matching('round_completed')[0].properties;
      assert.equal(completed.utm_campaign, 'launch');
      assert.equal(completed.utm_source, 'creator');
      assert.equal(completed.first_source, 'creator');
      assert.equal(completed.entry_domain, 'example.org');
      assert.equal(completed.$referring_domain, 'example.org');
      assert.ok(matching('$pageview').length);
      assert.ok(matching('$autocapture').length);
      assert.ok(!JSON.stringify(events.filter(e => e.event && e.event !== '$snapshot')).includes('testsecret'));
      const recapTitle = await page.locator('#recap h1').innerText();
      const replayData = JSON.stringify(matching('$snapshot').flatMap(e => e.properties.$snapshot_data));
      assert.ok(replayData.includes('Challenge a friend'));
      assert.ok(replayData.includes(recapTitle.split(' ')[0]));
      const id = matching('game_opened').at(-1).properties.distinct_id;
      assert.match(id, /^guest-/);
      assert.equal(matching('game_opened').at(-1).properties.profile_type, 'visitor');
      assert.equal(matching('guest_profile_created').length, 1);
      assert.equal(matching('guest_profile_created')[0].properties.distinct_id, id);
      const guestUpdates = () => matching('$set').filter(e => e.properties.$set?.profile_type === 'guest');
      assert.equal(guestUpdates().length, 1);
      assert.equal(guestUpdates()[0].properties.distinct_id, id);
      await page.goto(server.url, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#recap:visible');
      await page.waitForTimeout(3600);
      assert.ok(matching('game_opened').length >= 2);
      assert.equal(matching('game_opened').at(-1).properties.profile_type, 'guest');
      assert.equal(matching('game_opened').at(-1).properties.first_source, 'creator');
      assert.equal(matching('game_opened').at(-1).properties.last_source, 'creator');
      assert.equal(guestUpdates().length, 2);
      assert.equal(matching('guest_profile_created').length, 1);
      assert.ok(matching('game_opened').every(e => e.properties.distinct_id === id));
      assert.equal(matching('round_completed').length, 1);
      await preferences('#recap', false, false);
      await page.waitForTimeout(500);
      assert.equal(matching('replay_opted_out').length, 1);
      assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('ph_flopcast_'))), false);
      const before = requests.length;
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#recap:visible');
      await page.waitForTimeout(3500);
      assert.equal(requests.length, before);
      assert.deepEqual(errors, []);
      await preferences('#recap', true, false);
      await page.waitForTimeout(3600);
      assert.notEqual(matching('game_opened').at(-1).properties.distinct_id, id);
      await preferences('#recap', false, true);
      await preferences('#recap', false, false);
      assert.equal(matching('replay_opted_out').length, 1);
      console.log('Guest return, withdrawal and re-consent passed');
      return;
    }
    if (engine === webkit && mode === 'stats+replay') await page.screenshot({ path: '.preview/analytics-home.png' });
    assert.equal(await page.locator('#analyticsChoices, [aria-controls=analyticsChoices]').count(), 0);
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
    // Console events can land in a later replay batch than the first frames.
    await page.waitForTimeout(4800);
    if (mode.includes('replay')) {
      for (let i = 0; i < 20 && !events.some(e => e.event === '$snapshot' &&
        JSON.stringify(e.properties.$snapshot_data).includes('synthetic-console-check')); i++)
        await page.waitForTimeout(300);
    }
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
  for (const mode of ['gpc', 'dnt', 'legacy', 'funnel']) await run(chromium, mode);
  for (const mode of ['none', 'stats+replay']) {
    for (const engine of [chromium, webkit]) await run(engine, mode);
  }
  await Promise.all([run(chromium, 'stats'), run(webkit, 'replay')]);
} finally {
  server.close();
}
