// Offline V3 browser regression. Run with Node, Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href;

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.route(/^https?:/, r => r.abort());
    await page.goto(url + '#archive');
    await page.locator('.specs').waitFor();
    const press = name => page.locator('[data-act=' + name + ']:visible').first().click();
    const screen = () => page.locator('body').getAttribute('data-screen');
    // Fixed event timestamps make even a long inertial tail reproducible.
    let time = 0;
    const wheel = async (selector, x, y, gap = 16, extra = {}) =>
      page.locator(selector).first().evaluate((node, [deltaX, deltaY, stamp, options]) => {
        const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX, deltaY, ...options });
        Object.defineProperty(event, 'timeStamp', { value: stamp });
        return node.dispatchEvent(event);
      }, [x, y, time += gap, extra]);
    for (let i = 0; i < 10; i++) await wheel('#content', 0, 2);
    assert.equal(await screen(), 'studio');
    await wheel('.albumtop', 0, 94, 350);
    for (const dy of [65, 50, 41, 32, 24, 18, 12, 9, 7, 4, 2])
      await wheel('#content', 0, dy, 88);
    assert.equal(await screen(), 'feedback');
    await wheel('#content', 0, -2);
    assert.equal(await screen(), 'feedback');
    await wheel('#content', 0, -52);
    assert.equal(await screen(), 'studio');
    assert(await wheel('.chart', 0, -64, 300));
    assert(await wheel('.albumtop', 0, -49, 300, { ctrlKey: true }));
    assert.equal(await screen(), 'studio');
    await wheel('.albumtop', 0, -2, 300, { deltaMode: 1 });
    assert.equal(await screen(), 'home');
    for (let i = 0; i < 10; i++) await wheel('.paper', 2, 1, i ? 40 : 300);
    for (let i = 0; i < 20; i++) await wheel('.paper', 1, 3, 40);
    assert.equal(await screen(), 'sing');
    const lead = () => page.locator('.lyrics .lead').getAttribute('data-line');
    const line = Number(await lead());
    await wheel('.lyrics', 0, 52, 300);
    await wheel('.lyrics', 0, 31, 40);
    assert.equal(Number(await lead()), line + 1);
    assert.equal(await screen(), 'sing');
    await press('phrases');
    assert(await wheel('#popup', 0, -50, 300));
    await page.keyboard.press('Escape');
    assert.equal(await screen(), 'sing');
    assert.deepEqual(errors, []);
    console.log('PASS V3 wheel accumulation, long tail, reversal, dominant axis, lyrics and protected regions.');
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 });
