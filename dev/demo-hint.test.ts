import { expect, test } from 'vitest';
import { chromium, webkit } from 'playwright';
import { start } from './server.mjs';

for (const engine of [chromium, webkit]) test('demo discovery ' + engine.name(), async () => {
  const browser = await engine.launch();
  const server = await start({ port: 0, exact: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(4000);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });
      Object.defineProperty(navigator, 'userAgentData', { value: undefined });
    });
    await page.route('**/*', r => r.request().url().startsWith(server.url) ? r.continue() : r.abort());
    await page.clock.setFixedTime(new Date('2026-12-29T15:00:00'));
    await page.goto(server.url);
    await page.click('#start');
    const demo = page.locator('#page .demo a'), hint = page.locator('.demoHint');
    const adjust = async () => {
      const grab = await page.locator('#grab').boundingBox();
      const x = grab!.x + grab!.width / 2, y = grab!.y + grab!.height / 2;
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+42,y);
      await page.mouse.up();
    };
    const support = (os:string) => page.evaluate(`import('/state.js').then(({play}) => play.game.demoOs = [${JSON.stringify(os)}])`);
    await demo.scrollIntoViewIfNeeded();
    await support('mac');
    await adjust();
    expect(await hint.count()).toBe(0);
    await page.click('#go');
    await page.click('#next');
    await demo.scrollIntoViewIfNeeded();
    await support('windows');
    await adjust();
    expect(await hint.count()).toBe(0);
    await support('mac');
    await page.setViewportSize({width:1440,height:540});
    await page.locator('#folder').evaluate(el => el.scrollTop = 0);
    await adjust();
    expect(await hint.count()).toBe(0);
    await page.setViewportSize({width:1440,height:960});
    await demo.scrollIntoViewIfNeeded();
    await page.evaluate(() => Object.defineProperty(navigator, 'maxTouchPoints', {value:5, configurable:true}));
    await adjust();
    expect(await hint.count()).toBe(0);
    await page.evaluate(() => Object.defineProperty(navigator, 'maxTouchPoints', {value:0}));
    await adjust();
    await hint.waitFor();
    expect(await hint.innerText()).toContain('play it first!');
    expect(await hint.evaluate(node => getComputedStyle(node).pointerEvents)).toBe('none');
    await adjust();
    expect(await hint.count()).toBe(0);
    await page.goto(server.url + '?return');
    await page.click('#start');
    await demo.scrollIntoViewIfNeeded();
    await support('mac');
    await adjust();
    expect(await hint.count()).toBe(0);
    await page.evaluate(() => localStorage.removeItem('flopcast.demoKnown'));
    await page.goto(server.url + '?clicked');
    await page.click('#start');
    await demo.scrollIntoViewIfNeeded();
    await support('mac');
    await demo.evaluate(el => {
      el.addEventListener('click', e => e.preventDefault(), {once:true});
      (el as HTMLAnchorElement).click();
    });
    await adjust();
    expect(await hint.count()).toBe(0);
    expect(await page.evaluate(() => localStorage['flopcast.demoKnown'])).toBe('1');
  } finally { await browser.close(); server.close(); }
},20000);
