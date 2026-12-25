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
    await go('#library');
    await click('sources');
    await page.evaluate(() => {
      const input = document.querySelector('#localFolder');
      window.scanTest = paths => {
        const data = new DataTransfer();
        for (const path of paths) {
          const file = new File(['x'],path.split('/').pop());
          Object.defineProperty(file, 'webkitRelativePath', {value:path});
          data.items.add(file);
        }
        input.files = data.files;
        input.dispatchEvent(new Event('change'));
      };
      window.scanTest(['A/a.mp3','B/a.mp3','B/b.txt','B/<c>.FLAC']);
    });
    const names = page.locator('.sourceList b');
    assert.equal(await names.count(),3);
    assert((await names.allTextContents()).includes('<c>.FLAC'));
    await page.getByLabel('搜索本地音源').fill('B/');
    assert.equal(await names.count(),2);
    await page.evaluate(() => window.scanTest(['a.txt']));
    assert.equal(await names.count(),0);
    await page.evaluate(() => window.scanTest(Array.from({length:52},(_,i)=>i+'.wav')));
    assert.equal(await names.count(),50);
    await page.locator('[data-folder=forward]').click();
    assert.equal(await names.count(),2);
    await page.setViewportSize({width:320,height:640});
    assert(await page.locator('#popup').evaluate(el => el.scrollWidth <= el.clientWidth+1));
    await page.locator('[data-folder=clear]').click();
    assert.equal(await names.count(),0);
    await page.keyboard.press('Escape');
    await click('examples');
    assert.equal(await page.locator('.exampleRow').count(),32);
    assert.deepEqual(errors, []);
    console.log('PASS', require('node:path').basename(__filename));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
