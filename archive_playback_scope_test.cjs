// Optional offline browser test: node archive_playback_scope_test.cjs (Playwright + Edge).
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
    const status = () => el('#playScope').textContent();
    const loop = el('[data-act=loop]');
    const active = () => loop.evaluate(button => button.classList.contains('active'));
    const playingAt = t => page.waitForFunction(t => document.body.classList.contains('running') &&
      Number(document.querySelector('#progress').value) > t, t);
    await act('studio');
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await act('queue');
    await el('[data-queue="1"]').click();
    await playingAt(5.1);
    assert.match(await status(), /整曲 · 顺序播放 · 选区循环待用/);
    assert.equal(await loop.getAttribute('aria-pressed'), 'true');
    assert(!await active());
    await act('studioLoop');
    await playingAt(0.1);
    assert(await active());
    assert.match(await status(), /^选区循环/);
    await act('play');
    assert.match(await status(), /^暂停 · 选区循环/);
    assert(!await active());
    await act('play');
    assert(await active());
    await act('context');
    assert.match(await status(), /^带前后听一次/);
    await act('settings');
    await page.selectOption('#prefOrder', '1');
    assert.equal(await el('#prefScope').textContent(), await status());
    assert.match(await status(), /整曲模式 单曲循环/);
    await act('close');
    await page.waitForSelector('body:not(.running)');
    await act('spot');
    assert.match(await status(), /^片段一次/);
    assert(!await active());
    await page.waitForSelector('body:not(.running)');
    assert.equal(await status(), '从这里听到结尾 · 单曲循环');
    assert.equal(await el('footer .play').getAttribute('aria-label'), '播放整曲');
    assert.match(await el('.albumtop h1').textContent(), /蓝色回声/);
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 568 });
      const button = await el('.transport .play').boundingBox();
      const progress = await el('#progress').boundingBox();
      assert(button.y >= progress.y + progress.height);
      assert(await el('.transport .play').evaluate(node => {
        const r = node.getBoundingClientRect();
        return document.elementFromPoint(r.left + r.width / 2, r.top + 2).closest('button') === node;
      }));
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await act('sing');
    await page.setViewportSize({ width: 320, height: 568 });
    const strip = await el('#playScope').boundingBox();
    assert(strip.height <= 16 && strip.y + strip.height <= 568);
    assert(strip.y >= await el('.transport').evaluate(n => n.getBoundingClientRect().bottom));
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS #146');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
