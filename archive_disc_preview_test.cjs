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
  await page.goto(require('node:url').pathToFileURL(join(__dirname, 'index.html')).href + '#archive');
  await page.setContent(demo);
  await page.locator('.cabinet').waitFor();
  const current = page.locator('.identity h1');
  const first = await current.textContent();
  const cover = () => page.locator('.case .labelArt').getAttribute('src');
  const initial = await cover();
  const palette = () => page.evaluate(() => ['--tray', '--disc-glow'].map(p => document.body.style.getPropertyValue(p)));
  const warm = await palette();
  const serial = () => page.locator('.catalog strong').textContent();
  const ink = () => page.locator('.case .discPrint').textContent();
  assert.equal(await page.locator('.peek').count(), 0);
  if (!touch) {
    assert(!await page.locator('[data-act=previewDiscs]').isVisible());
    await page.locator('.s1').hover();
    assert.notEqual(await cover(), initial);
    assert.notDeepEqual(await palette(), warm);
    assert.match(await serial(), /002$/);
    assert.match(await ink(), /BLUE ECHO/);
    assert.equal(await current.textContent(), first);
    assert.equal(await page.locator('.current b').textContent(), first);
    await page.mouse.move(0, 0);
    assert.equal(await cover(), initial);
    assert.deepEqual(await palette(), warm);
    assert.match(await serial(), /001$/);
    await page.keyboard.press('Tab');
    await page.locator('.s2').focus();
    assert.match(await ink(), /FOREST LETTER/);
    assert.match(await serial(), /003$/);
    assert.equal(await current.textContent(), first);
    await page.locator('.s2').press('Enter');
    assert.equal(await current.textContent(), names[1]);
    const selected = await cover();
    await page.locator('.s1').hover();
    assert.equal(await cover(), initial);
    await page.locator('.s1').click();
    await page.mouse.move(0, 0);
    assert.equal(await cover(), initial);
    assert.notEqual(await cover(), selected);
    assert.equal(await current.textContent(), first);
    await page.locator('.transport .play').click();
    await page.waitForSelector('body.running');
    await page.locator('.s1').hover();
    assert.match(await ink(), /BLUE ECHO/);
    assert.equal(await page.locator('.current b').textContent(), first);
    assert(await page.locator('body.running').count());
    await page.mouse.move(0, 0);
    await page.locator('.transport .play').click();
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
    await page.evaluate(() => scrollTo(0, 0));
    const next = await page.locator('.s1').getAttribute('data-track');
    await page.locator('.s1').tap();
    assert(!await popup.count());
    assert.equal(await page.locator('.case').getAttribute('data-disc'), next);
    assert.equal(await page.locator('.current b').textContent(), await current.textContent());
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
