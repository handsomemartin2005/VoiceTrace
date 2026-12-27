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
    await go('#studio');
    await page.locator('[data-layout=pro]').click();
    await click('mixMap');
    await page.waitForSelector('.mixMap',{timeout:30000});
    await page.keyboard.press('Escape');
    await page.goto('about:blank');
    // Stub only the whole-song response. Leave selection analysis on its own worker.
    await page.addInitScript(() => {
      const Real = Worker;
      window.Worker = class extends Real {
        postMessage(data, transfer) {
          if (!data.recheck || data.x.length !== 640000) return super.postMessage(data,transfer);
          window.whole = [data.first,data.x.length];
          const note = (start,reg) => ({start,end:start+1.25,mix:{reg,strength:'强弱待定',color:'偏头色彩'}});
          const highs = window.empty ? [] : [note(31,'reg.mix'), note(10,'reg.head'),
            note(0,null), note(2,'reg.head_mix'), note(41,'reg.chest_mix')];
          const reply = this.onmessage;
          window.reply = () => reply({data:{out:{highs}}});
          if (!window.delay) window.reply();
        }
      };
    });
    await go('#studio');
    await page.locator('[data-layout=pro]').click();
    await click('mixMap');
    const rows = page.locator('[data-mix-row]');
    assert.deepEqual(await page.evaluate(() => window.whole), [0,640000]);
    assert.equal(await rows.count(),2);
    assert.match(await rows.first().textContent(),/00:02.*强弱待定/s);
    await rows.last().click();
    assert.match(await page.locator('.times').innerText(),/00:31/);
    await click('mixMap');
    await click('clearMix');
    await page.evaluate(() => { window.delay = true; });
    await click('mixMap');
    await click('mixMap');
    await page.evaluate(() => window.reply());
    assert(!await page.locator('#popup').isVisible());
    await page.setViewportSize({width:320,height:640});
    await page.evaluate(() => { window.delay = false; window.empty = true; });
    await click('mixMap');
    assert.match(await page.locator('.mixMap').innerText(),/未找到/);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:1366,height:768});
    await click('nextTrack');
    assert.equal(await page.locator('[data-act=mixMap]').textContent(),'标记混声');
    assert.deepEqual(errors, []);
    console.log('PASS', require('node:path').basename(__filename));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
