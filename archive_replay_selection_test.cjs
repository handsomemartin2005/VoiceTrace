// Optional offline browser test: node archive_replay_selection_test.cjs (Playwright + Edge).
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    const el = selector => page.locator(selector);
    const act = key => el('[data-act="' + key + '"]:visible').first().click();
    await page.waitForSelector('.specs');
    await act('studio');
    await page.getByRole('button', { name: '专业', exact: true }).click();
    const times = () => el('.times').textContent();
    const playhead = () => el('#progress').inputValue().then(Number);
    const chart = await el('.chart').boundingBox();
    const point = f => [chart.x + chart.width * f, chart.y + 60];
    await page.mouse.move(...point(.22));
    await page.mouse.down();
    await page.mouse.move(...point(.43), { steps: 6 });
    await page.mouse.up();
    const selection = await times(), start = await playhead();
    assert(!selection.includes('15.00 – 00:20.00'));
    async function queue(i) {
      await act('queue');
      await el('[data-queue="' + i + '"]').click();
      await page.waitForSelector('body.running .replaySelection');
      assert(await playhead() < 4);
      assert(await el('.chart .needle').isVisible());
    }
    await queue(0);
    assert.equal(await times(), selection);
    assert.equal(await el('.replaySelection b').textContent(), '保留选区');
    await act('returnToSelection');
    assert(!await el('.replaySelection').isVisible());
    assert.equal(await playhead(), start);
    assert.equal(await times(), selection);
    await queue(1);
    const next = await times();
    assert.equal(next, '00:00.00 – 00:05.00');
    assert.equal(await el('.replaySelection b').textContent(), '新曲选区');
    await act('play');
    await page.waitForSelector('.digest .hear');
    await page.evaluate(() => {
      HTMLAnchorElement.prototype.click = function () {
        window.exported = fetch(this.href).then(r => r.text());
      };
    });
    await act('export');
    const report = await page.evaluate(() => window.exported);
    assert(report.includes(next) && report.includes(await el('.albumtop h1').textContent()));
    await el('.ruler [data-act=save]').click();
    await act('marks');
    assert.equal(await el('[data-mark="0"] small').textContent(), next.replaceAll(' ', ''));
    await act('close');
    await act('studioLoop');
    assert.equal(await el('#tracksub').textContent(), '选区循环');
    assert(await playhead() < 5);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS #147');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
