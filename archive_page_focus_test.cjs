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
    const focused = selector => page.locator(selector + ':focus-visible').count();
    const enter = async selector => {
      for (let i = 0; i < 48 && !await focused(selector); i++) await page.keyboard.press('Tab');
      assert(await focused(selector), 'tab to ' + selector);
      await page.keyboard.press('Enter');
    };
    for (const mode of ['reduce', 'no-preference']) {
      await page.emulateMedia({ reducedMotion: mode });
      await enter('header [data-act=studio]');
      assert(await focused('.albumtop h1'));
      await page.keyboard.press('Tab');
      assert(await focused('.albumtop button'));
      await enter('.albumtop [data-act=sing]');
      assert(await focused('.tabs .picked'));
      await enter('.lyTop [title="退出练唱"]');
      assert(await focused('.albumtop [data-act=sing]'));
      await enter('header [data-act=home]');
      assert(await focused('header [data-act=studio]'));
      assert.equal(await page.locator('body.running').count(), 0);
      await page.keyboard.press('?');
      assert(await page.locator('#popup :focus').count());
      await page.keyboard.press('f');
      assert.equal(await screen(), 'home');
      assert(await page.locator('#popup :focus').count());
      await page.keyboard.press('Escape');
    }
    await press('studio');
    assert.equal(await page.locator('.albumtop h1:focus').count(), 0);
    await page.keyboard.press('f');
    assert(await focused('.tabs .picked'));
    assert.deepEqual(errors, []);
    console.log('PASS V3 page focus, returning to the trigger, modal isolation and reduced motion.');
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 });
