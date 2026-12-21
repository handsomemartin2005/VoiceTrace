// Playwright with Edge. Only the names in the in-memory demo fixture are changed.
'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const names = ['第二张 · Preview & 中文 ', '第三张 · LongTrackName'].map(s => s.repeat(4).trim());
const demo = readFileSync(join(__dirname, 'index.html'), 'utf8')
  .replace('蓝色回声', names[0]).replace('林间来信', names[1]);

async function exercise(browser, width, height) {
  const touch = width < 900;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(7000);
  await page.route(/^https?:/, route => route.abort());
  await page.goto(require('node:url').pathToFileURL(join(__dirname, 'index.html')).href);
  await page.setContent(demo);
  await page.locator('#enterArchive').click();
  const current = page.locator('.identity h1');
  const first = await current.textContent();
  if (!touch) {
    assert(!await page.locator('[data-act=previewDiscs]').isVisible());
    await page.locator('.s1').hover();
    assert.equal(await page.locator('.s1 .peek').evaluate(n => getComputedStyle(n).opacity), '1');
    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    await page.locator('.s2').focus();
    assert.equal(await page.locator('.s2 .peek').evaluate(n => getComputedStyle(n).opacity), '1');
    assert.equal(await current.textContent(), first);
    await page.locator('.s2').press('Enter');
    assert.equal(await current.textContent(), names[1]);
  } else {
    const handle = page.locator('[data-act=previewDiscs]');
    const box = await handle.boundingBox();
    assert(box && Math.min(box.width, box.height) >= 44, 'preview target');
    const popup = page.locator('#popup[open]');
    assert(!await popup.count());
    assert.equal(await current.textContent(), first);
    await page.locator('.transport .play').tap();
    await page.waitForSelector('body.running');
    const time = () => page.locator('#progress').inputValue().then(Number);
    const start = await time();
    await handle.tap();
    const cards = popup.locator('.discChoices article');
    assert.deepEqual(await cards.locator('strong').allTextContents(), names);
    assert(await cards.evaluateAll(nodes => nodes.every(n => {
      const title = n.querySelector('strong');
      return n.querySelector('img').naturalWidth && title.scrollWidth <= title.clientWidth + 1 &&
        title.scrollHeight <= title.clientHeight + 1 && n.getBoundingClientRect().right <= innerWidth;
    })));
    await popup.getByRole('button', { name: '取消' }).tap();
    assert.equal(await current.textContent(), first);
    assert(await page.locator('body.running').count());
    await page.waitForFunction(t => +document.querySelector('#progress').value > t, start);
    await page.locator('.transport .play').tap();
    await page.evaluate(() => {
      window.repaints = 0;
      new MutationObserver(records => { window.repaints += records.length; })
        .observe(document.querySelector('#content'), { childList: true });
    });
    await handle.tap();
    const choice = width === 320 ? 1 : 0;
    await cards.nth(choice).locator('button').tap();
    assert.equal(await current.textContent(), names[choice]);
    const cdp = await page.context().newCDPSession(page);
    const swipe = (type, y) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: y ? [{ x: box.x + 12, y }] : []
    });
    await swipe('touchStart', box.y + 24);
    await swipe('touchMove', box.y - 20);
    await swipe('touchMove', box.y - 60);
    await swipe('touchEnd');
    await page.waitForFunction(() => scrollY > 0);
    assert.equal(await page.evaluate(() => window.repaints), 1);
    assert(!await popup.count());
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Archive preview OK', width);
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    for (const size of [[320, 568], [390, 844], [1366, 768]]) await exercise(browser, ...size);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
