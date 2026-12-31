// Run offline with Playwright and Edge: node archive_studio_navigation_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function silence() {
  const wav = Buffer.alloc(44 + 16000 * 2 * 12);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  return { name: '本地静音测试'.repeat(8) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function exercise(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.route(/^https?:/, route => route.abort());
  await page.goto(pathToFileURL(__dirname + '/index.html').href + '#studio');
  const at = selector => page.locator(selector);
  const activate = el => mobile ? el.tap() : el.press('Enter');
  const range = () => at('.ruler .times').innerText();
  const sing = at('.albumtop').getByRole('button', { name: '跟着唱' });
  const back = at('.albumtop').getByRole('button', { name: '回到练习' });
  const tools = at('.tools');
  const checkGuide = async () => {
    const hint = await at('#chartGuide').innerText();
    const name = await at('.chart').getAttribute('aria-label');
    if (mobile) {
      assert.doesNotMatch(hint + name, /滚轮|上滚|下滚/);
      assert.match(hint, /下图.*选.*起.*止/);
      assert.match(name, /拖动起点或终点/);
    } else {
      assert.match(hint, /滚轮调长短/);
      assert.match(name, /下滚扩选，上滚缩短/);
    }
    assert(await at('#chartGuide').evaluate(el => {
      const box = el.getBoundingClientRect();
      return [...el.children].every(child => {
        const rect = child.getBoundingClientRect();
        return rect.left >= Math.max(0, box.left) - 1 && rect.right <= Math.min(innerWidth, box.right) + 1;
      });
    }), 'both chart hints fit the toolbar');
  };
  await at('.chart').waitFor();
  await checkGuide();
  assert.match(await tools.innerText(), /点唱名/);
  assert.match(await at('.chart').getAttribute('aria-label'), /唱名/);
  await at('header [data-act=import]').click();
  await page.setInputFiles('#choose', silence());
  await at('#popup').waitFor({ state: 'hidden' });
  await at('.result-more [data-act=studio]:visible, header [data-act=studio]:visible').last().click();
  await back.waitFor();
  // Large touch screens and narrow mouse windows still need their own controls.
  await page.setViewportSize({ width: mobile ? 1024 : 390, height: 844 });
  await checkGuide();
  await at('[data-layout=pro]').click();
  for (const width of mobile ? [320, 390] : [1024, 1366]) {
    await page.setViewportSize({ width, height: mobile ? 844 : 768 });
    await checkGuide();
    assert(await at('.albumtop .meta').evaluate(n => n.scrollWidth <= n.clientWidth + 1),
      'track duration must remain readable at ' + width);
    for (const label of [back.locator('span'), sing.locator('span'), at('#actual'), at('#chartGuide')]) {
      assert(await label.isVisible(), 'visible guidance at ' + width);
      const rect = await label.boundingBox();
      assert(rect.x >= 0 && rect.x + rect.width <= width, 'fits viewport at ' + width);
    }
    if (!mobile) {
      const title = await at('.albumtop h1').boundingBox();
      const badge = await at('.albumtop .badge').boundingBox();
      assert(badge.y < title.y + title.height, 'badge should not add a row');
    }
  }
  assert.doesNotMatch(await tools.innerText(), /唱名|参考音符/);
  assert.doesNotMatch(await at('.chart').getAttribute('aria-label'), /唱名/);
  assert.match(await tools.innerText(), /上图.*拖|拖.*上图/);
  assert.match(await tools.innerText(), /下图.*选/);
  assert.match(await tools.innerText(), /线越高.*音越高/);
  await activate(at('[data-view=volume]'));
  assert.match(await tools.innerText(), /线越高.*声音越响/);
  assert.equal(await at('[data-view=volume]').getAttribute('aria-pressed'), 'true');
  await activate(at('[data-view=pitch]'));
  await at('[data-act=fit]').click();
  const before = await range();
  if (!mobile) {
    const wave = at('.over');
    const rect = await wave.boundingBox();
    const mid = rect.x + rect.width / 2, row = rect.y + rect.height / 2;
    const move = (delta, steps = 1) => page.mouse.move(mid + delta, row, { steps });
    const position = async () => Number(await at('#progress').inputValue());
    await page.evaluate(() => {
      window.repaints = { chart: 0, over: 0 };
      const w = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
      for (const key of ['chart', 'over']) {
        const canvas = document.querySelector('.' + key + ' canvas');
        Object.defineProperty(canvas, 'width', { ...w, set(v) {
          repaints[key]++;
          w.set.call(this, v);
        } });
      }
    });
    const counts = () => page.evaluate(() => ({ ...repaints }));
    await at('.ruler [data-act=studioOnce]').click();
    await at('body.running').waitFor();
    await move(0);
    await page.mouse.down();
    const full = await counts();
    await move(120, 24);
    await move(0);
    await page.mouse.up();
    assert.deepEqual(await counts(), full, 'a full-width viewport cannot be panned');
    assert.equal(await at('body.running').count(), 1);
    assert(await position() < 5, 'dragging back to the start is not a tap');

    // With a zoomed viewport, dragging farther out at the edge is also a no-op.
    await wave.click({ position: { x: 4, y: rect.height / 2 } });
    await at('.zoom [data-act=more]').click();
    await move(0);
    await page.mouse.down();
    const edge = await counts();
    await move(-100, 5);
    assert.deepEqual(await counts(), edge);
    assert.equal(await at('body.running').count(), 1);
    await move(120);
    assert((await counts()).chart > edge.chart);
    assert.equal(await at('body.running').count(), 0);
    const stopped = await position();
    await move(0);
    await page.mouse.up();
    assert.equal(await position(), stopped);

    // A cancelled gesture cannot be mistaken for a click on release.
    for (const type of ['pointercancel', 'lostpointercapture']) {
      await wave.evaluate(el => el.addEventListener('pointerdown', e => {
        window.gestureId = e.pointerId;
      }, { once: true }));
      await page.mouse.down();
      await wave.evaluate((el, name) => el.dispatchEvent(
        new PointerEvent(name, { pointerId: gestureId })), type);
      await page.mouse.up();
      assert.equal(await position(), stopped);
    }
    await page.mouse.click(mid, row, { button: 'right' });
    assert.equal(await position(), stopped);
    await page.mouse.click(mid, row);
    assert(Math.abs(await position() - 6) < .03);
    assert.equal(await range(), before);
    await at('[data-act=fit]').click();
  }
  const box = await at('.chart').boundingBox();
  const x = box.x + box.width * .3, y = box.y + box.height / 2;
  const end = box.x + box.width * .65;
  if (mobile) {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x, y }]);
    for (let step = 1; step <= 8; step++)
      await touch('touchMove', [{ x: x + (end - x) * step / 8, y }]);
    await touch('touchEnd', []);
    // No cooldown or retry. The first tap after this swipe must open sing mode.
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(end, y, { steps: 4 });
    await page.mouse.up();
  }
  const selected = await range();
  assert.notEqual(selected, before);
  await at('.digest [data-act=detail]').waitFor();
  await activate(sing);
  await activate(at('.lyTop [title="退出练唱"]'));
  assert.equal(await range(), selected);
  if (mobile) {
    const cdp = await page.context().newCDPSession(page);
    const box = await at('.chart').boundingBox();
    const swipe = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const x = box.x + box.width * .5, y = box.y + box.height * .8;
    // Register before the swipe. A positive scrollY alone can be the
    // first frame of a fling, when a tap only stops the scroll.
    const scroll = await page.evaluateHandle(() => {
      const state = { ended: false };
      document.addEventListener('scrollend', () => { state.ended = true; }, { once: true });
      return state;
    });
    await swipe('touchStart', [{x, y}]);
    for (let step = 1; step <= 6; step++)
      await swipe('touchMove', [{ x, y: y - step * 15 }]);
    await swipe('touchEnd', []);
    await page.waitForFunction(state => state.ended && scrollY > 0, scroll);
    await scroll.dispose();
    assert.equal(await range(), selected, 'vertical scrolling keeps the selection');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => scrollY === 0);
  }
  await activate(back);
  assert.equal(await at('.feedback-page .times').innerText(), selected);
  assert.equal(await at('body.running').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    await exercise(browser, false);
    await exercise(browser, true);
    console.log('PASS #223 studio chart hints, keyboard, touch, sing and return with the selected interval.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
