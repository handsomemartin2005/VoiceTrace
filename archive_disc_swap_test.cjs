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
    await go('#archive');
    await page.waitForSelector('.case');
    for (const source of ['.s1', '.s2', '.library [data-track="1"]']) {
      if (source.includes('library')) {
        await click('library');
        await page.waitForSelector('.library');
      }
      const motion = await page.evaluate(sel => {
        const button = document.querySelector(sel);
        const id = +button.dataset.track;
        button.click();
        const spin = key => document.querySelector(key + ' .disc')?.getAnimations()
          .find(a => a.effect.getKeyframes()[0].rotate);
        return [id, document.querySelector('.catalog strong').textContent,
          spin('.case')?.effect.getKeyframes()[0].rotate,
          spin('.departing')?.effect.getKeyframes().at(-1).rotate];
      }, source);
      assert(motion[1].endsWith(String(motion[0]+1).padStart(3,'0')));
      assert(parseFloat(motion[2])*parseFloat(motion[3]) < 0);
      await page.waitForSelector('.departing',{state:'detached'});
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await click('nextDisc');
    assert.equal(await page.locator('.departing').count(), 0);
    assert.equal(await page.locator('.case .disc').evaluate(el => el.getAnimations().length), 0);
    assert.deepEqual(errors, []);
    console.log('PASS', require('node:path').basename(__filename));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
