// Optional offline browser regression. Run with Playwright and Edge: node archive_line_preview_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

async function drag(p, distance) {
  const rect = await p.locator('.lyrics .lead').boundingBox();
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x, y - distance, {steps: 7});
  return {x, y};
}

async function exercise(p) {
  const preview = p.locator('.lyTop .linePreview');
  const lead = async () => Number(await p.locator('.lyrics .lead').getAttribute('data-line'));
  const time = () => p.locator('#progress').inputValue();
  async function check(distance, target, cancel = false) {
    const before = await lead(), previous = await time();
    const { x, y } = await drag(p, distance);
    assert.equal(await time(), previous);
    assert.equal(await lead(), before);
    if (target !== before) {
      assert(await preview.isVisible(), 'drag should show the snapped destination');
      assert.match(await preview.textContent(), new RegExp('第 ' + (target + 1) + ' 句 · 00:' + String(target * 5).padStart(2, '0')));
    } else assert.equal(await preview.count(), 0);
    if (cancel === 'return') await p.mouse.move(x, y);
    if (cancel === 'cancel') await p.locator('.paper').dispatchEvent('pointercancel', {pointerId: 1});
    if (cancel) assert.equal(await preview.count(), 0);
    await p.mouse.up();
    assert.equal(await preview.count(), 0);
    assert.equal(await lead(), cancel ? before : target);
    assert.equal(Number(await time()), cancel || target === before ? Number(previous) : target * 5);
    assert.equal(await p.locator('body.running').count(), 0, 'no extra click playback');
  }
  await check(14, 3);
  await check(90, 4, 'cancel');
  await check(90, 4, 'return');
  await check(90, 4);
  await check(265, 7);
  await check(92, 7);
  await check(-270, 4);
  await p.evaluate(() => document.body.dataset.lyricSize = 'large');
  await p.emulateMedia({reducedMotion: 'reduce'});
  await p.setViewportSize({width: 390, height: 844});
  await check(-267, 1);
  await check(-220, 0);
  await check(-100, 0);
  await p.setViewportSize({width: 844, height: 390});
  await check(80, 1);
  console.log('PASS snapped drag, cancellation, bounds, large text, portrait and landscape.');
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    await page.goto(url);
    await page.waitForSelector('.lyrics .lead');
    await exercise(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1 });
