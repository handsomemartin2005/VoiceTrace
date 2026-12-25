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
    const close = () => page.locator('.lyTop [title="退出练唱"]').click();
    const position = () => page.locator('#progress').inputValue();
    await press('sing');
    await close();
    assert.equal(await screen(), 'home');
    await press('studio');
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await press('more');
    const title = await page.locator('.albumtop h1').innerText();
    const start = await position();
    for (const keyboard of [false, true]) {
      if (keyboard) await page.keyboard.press('f');
      else await press('sing');
      assert.equal(await screen(), 'sing');
      if (keyboard) await page.keyboard.press('f');
      else await close();
      assert.equal(await screen(), 'studio');
      assert.equal(await page.locator('.albumtop h1').innerText(), title);
      assert.equal(await page.locator('.zoom output').innerText(), '2×');
      assert.equal(await position(), start);
    }
    await press('pageDown');
    await press('pageDown');
    await page.keyboard.press('f');
    assert.equal(await screen(), 'feedback');
    await press('pageUp');
    await press('sing');
    await press('queue');
    await page.locator('[data-queue="1"]').click();
    await close();
    assert.equal(await screen(), 'home');
    await press('studio');
    assert.notEqual(await page.locator('.albumtop h1').innerText(), title);
    assert.equal(await page.locator('.zoom output').innerText(), '1×');
    await page.goto(url + '#sing');
    await page.reload();
    await close();
    assert.equal(await screen(), 'home');
    assert.deepEqual(errors, []);
    console.log('PASS V3 return from singing via button and F, changed track, direct link.');
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 });
