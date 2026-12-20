// Optional offline browser test: node archive_mobile_menu_test.cjs (Playwright + Edge).
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    for (const [width, height] of [[320, 568], [390, 844], [320, 240]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route(/^https?:/, route => route.abort());
      await page.goto(pathToFileURL(__dirname + '/index.html').href + '#sing');
      const el = selector => page.locator(selector);
      const act = key => el('[data-act="' + key + '"]:visible').first().tap();
      await page.waitForSelector('.lyTop');
      const menu = el('[data-act=practiceMenu]');
      const pos = () => el('#progress').inputValue();
      const title = () => el('.lyTop b').textContent();
      const first = await title(), previous = await pos();
      const box = await menu.boundingBox();
      assert(box && Math.min(box.width, box.height) >= 44);
      await menu.tap();
      await page.selectOption('#practiceOrder', '1');
      await act('queue');
      assert.match(await el('#popup p').filter({ hasText: '共 3 首' }).textContent(), /单曲循环/);
      await act('close');
      assert.equal(await title(), first);
      assert.equal(await pos(), previous);
      await menu.focus();
      await menu.press('Enter');
      assert.equal(await el('#practiceOrder').inputValue(), '1');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#popup', { state: 'hidden' });
      assert(await menu.evaluate(button => document.activeElement === button));
      await menu.tap();
      await act('queue');
      await el('[data-queue="1"]').tap();
      assert.notEqual(await title(), first);
      assert(await el('body.focus.running').count());
      await menu.tap();
      await act('cover');
      await page.waitForSelector('#enterArchive');
      await el('#enterArchive').tap();
      await page.waitForSelector('.identity h1');
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS #145');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
