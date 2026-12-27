// Optional offline test with Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({channel: 'msedge', args: ['--mute-audio']});
  try {
    const page = await browser.newPage({offline: true, viewport: {width: 1366, height: 768}});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const go = hash => page.goto(pathToFileURL(__dirname + '/index.html').href + hash);
    const click = key => page.locator('[data-act="' + key + '"]:visible').first().click();
    for (const width of [1366,390,320]) {
      await page.setViewportSize({width,height:768});
      await page.goto('about:blank');
      await go('#cover');
      await page.waitForSelector('.startIntro h1');
      await page.evaluate(() => document.fonts.ready);
      const fonts = await page.evaluate(() => Array.from(document.fonts,
        f => [f.family.replaceAll('"',''), f.status]));
      for (const face of ['VT Brush','VT Pen'])
        assert(fonts.some(([name,status]) => name === face && status === 'loaded'));
      assert(await page.locator('.startIntro h1').evaluate(el =>
        getComputedStyle(el).fontFamily.includes('VT Brush') && el.scrollWidth <= el.clientWidth+1));
      await page.locator('#enterArchive').click();
      await page.locator('#cover').waitFor({state:'detached'});
      await page.waitForSelector('.identity h1');
      assert(await page.locator('.identity h1').evaluate(el =>
        getComputedStyle(el).fontFamily.includes('STXingkai')));
      assert(!await page.locator('#now').evaluate(el => getComputedStyle(el).fontFamily.includes('STXingkai')));
    }
    assert.deepEqual(errors, []);
    console.log('PASS', require('node:path').basename(__filename));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
