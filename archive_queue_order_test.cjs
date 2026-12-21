// Offline V3 browser regression. Run with Node, Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href;

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, hasTouch: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(30000);
    await page.route(/^https?:/, r => r.abort());
    await page.goto(url + '#archive');
    await page.locator('.specs').waitFor();
    const press = name => page.locator('[data-act=' + name + ']:visible').first().click();
    await page.evaluate(() => {
      window.starts = [];
      AudioBufferSourceNode.prototype.start = function () { window.starts.push(this) };
    });
    const ended = () => page.evaluate(() => window.starts.at(-1).onended());
    const count = () => page.evaluate(() => window.starts.length);
    const library = () => page.locator('.library [data-track] .text b').allTextContents();
    const order = () => page.locator('.queueList [data-queue]').evaluateAll(buttons =>
      buttons.map(b => Number(b.dataset.queue)));
    await press('library');
    const names = await library();
    await press('home');
    await press('save');
    await press('next');
    const selection = await page.locator('#interval').innerText();
    await press('play');
    await press('queue');
    const edit = (id, action) => page.locator('[data-item="' + id + '"][data-move="' + action + '"]');
    assert.equal(await edit(2, 'next').count(), 1);
    await edit(2, 'next').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await order(), [0, 2, 1]);
    assert.match(await page.locator('[data-queue="2"]').innerText(), /下一首/);
    assert(await page.locator('#popup :focus').count());
    await page.setViewportSize({ width: 360, height: 780 });
    await edit(2, 'down').tap();
    assert.deepEqual(await order(), [0, 1, 2]);
    await edit(2, 'up').tap();
    assert.deepEqual(await order(), [0, 2, 1]);
    assert(await page.locator('#popup').evaluate(d => d.scrollWidth <= d.clientWidth + 1));
    await page.setViewportSize({ width: 1366, height: 768 });
    assert.equal(await count(), 1);
    assert.equal(await page.locator('#interval').innerText(), selection);
    await ended();
    assert.equal(await page.locator('.current b').innerText(), names[2]);
    assert.equal(await count(), 2);
    await page.keyboard.press('Escape');
    await press('library');
    assert.deepEqual(await library(), names);
    await press('marks');
    assert.match(await page.locator('#popup').innerText(), new RegExp(names[0]));
    await page.keyboard.press('Escape');
    await ended();
    assert.equal(await page.locator('.current b').innerText(), names[1]);
    await ended();
    assert.equal(await count(), 3);
    for (const mode of ['单曲循环', '随机播放']) {
      await press('order');
      await press('queue');
      assert.match(await page.locator('#popup').innerText(), new RegExp(mode));
      assert.equal(await page.locator('[data-move]').count(), 0);
      await page.keyboard.press('Escape');
    }
    assert.deepEqual(errors, []);
    console.log('PASS V3 queue changes by keyboard and touch, order at track end, library and marks.');
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 });
