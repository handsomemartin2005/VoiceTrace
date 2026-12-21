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
    const list = page.getByRole('tablist');
    assert.equal(await list.getByRole('tab').count(), 3);
    const tab = list.getByRole('tab', { selected: true });
    const interval = await page.locator('#interval').innerText();
    for (let i = 0; i < 16 && !(await list.locator(':focus').count()); i++)
      await page.keyboard.press('Tab');
    for (const [key, name, content] of [['', '音轨档案', '.identity'],
      ['ArrowRight', '同步练唱', '.lyrics .lead'], ['ArrowRight', '音轨库', '.library h1'],
      ['ArrowLeft', '同步练唱', '.lyrics .lead'], ['ArrowLeft', '音轨档案', '.identity']]) {
      if (key) await page.keyboard.press(key);
      assert.equal(await tab.getAttribute('aria-label'), name);
      assert.equal(await list.locator('[tabindex="0"]').count(), 1);
      assert(await tab.evaluate(el => el === document.activeElement));
      assert(await page.locator(content).isVisible());
      assert.equal(await page.getByRole('tabpanel').getAttribute('aria-labelledby'), await tab.getAttribute('id'));
    }
    await page.keyboard.press('Control+ArrowRight');
    assert.equal(await page.locator('#interval').innerText(), interval);
    await page.locator('#progress').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#interval').innerText(), interval);
    await page.locator('.actions [data-act=studio]').focus();
    await page.keyboard.press('ArrowRight');
    assert.notEqual(await page.locator('#interval').innerText(), interval);
    await press('studio');
    await page.keyboard.press('ArrowLeft');
    assert(await page.locator('.chart').isVisible());
    await page.keyboard.press('?');
    assert.match(await page.locator('#popup').innerText(), /页签/);
    await page.keyboard.press('Escape');
    await press('home');
    await page.setViewportSize({ width: 844, height: 390 });
    await tab.focus();
    await page.keyboard.press('ArrowRight');
    assert(await tab.isVisible());
    assert(await tab.evaluate(el => el === document.activeElement));
    assert.deepEqual(errors, []);
    console.log('PASS V3 horizontal tab keyboard route, focus, names, shortcut scope and landscape.');
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 });
