// Offline regression for the studio switch. Node, Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function localRecording() {
  const wav = Buffer.alloc(44 + 16000 * 2 * 12);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  return { name: '本地静音练习'.repeat(6) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function exercise(browser, mobile) {
  const page = await browser.newPage({ reducedMotion: 'reduce', isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/, route => route.abort());
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype, scale = proto.scale, fillText = proto.fillText;
    proto.scale = function(...args) {
      if (this.canvas.closest('.chart')) window.axisLabels = [];
      return scale.apply(this,args);
    };
    proto.fillText = function(...args) {
      if (this.canvas.closest('.chart')) window.axisLabels.push(args[0]);
      return fillText.apply(this,args);
    };
  });
  const axis = () => page.evaluate(() => window.axisLabels);
  await page.goto(pathToFileURL(__dirname + '/index.html').href + '#studio');
  const el = selector => page.locator(selector);
  const button = name => page.getByRole('button', { name, exact: true });
  const enter = control => mobile ? control.tap() : control.press('Enter');
  const range = () => el('.ruler .times').textContent();
  const basic = button('新手'), pro = button('专业');
  const checkMode = async simple => {
    assert.equal(await basic.getAttribute('aria-pressed'), String(simple));
    assert.equal(await pro.getAttribute('aria-pressed'), String(!simple));
    assert.match(await el('.over').getAttribute('title'), simple ? /点击上图找位置/ : /拖动/);
    if (simple) {
      assert.match(await el('.tools').innerText(), /点击上图找位置/);
      assert.doesNotMatch(await el('.tools').innerText(), /放大后/);
    }
    for (const selector of ['.zoom', '[data-act=focusRange]', '.albumtop [data-act=export]'])
      assert.equal(await el(selector).isVisible(), !simple, selector);
    for (const control of [basic, pro, el('.chart'), el('.digest [data-act=detail]')])
      assert(await control.isVisible());
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  };
  await el('.digest [data-act=detail]').waitFor();
  assert(await basic.isVisible(), 'mode switch is discoverable');
  await checkMode(true);
  if (mobile) {
    await el('header [data-act=import]').tap();
    await page.setInputFiles('#choose', localRecording());
    await el('#popup').waitFor({ state: 'hidden' });
    await el('.result-more [data-act=studio]:visible, header [data-act=studio]:visible').last().tap();
    await el('.digest [data-act=detail]').waitFor();
    await page.setViewportSize({ width: 320, height: 568 });
    for (const control of [button('听一遍'), button('循环练习')]) {
      assert(await control.evaluate(n => {
        const box = n.getBoundingClientRect(), footer = document.querySelector('footer').getBoundingClientRect();
        return box.height >= 44 && box.top >= 0 && box.bottom <= footer.top &&
          n.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      }), 'both buttons fit above the player without scrolling');
    }
  }
  for (const width of mobile ? [320, 390] : [1024, 1366]) {
    await page.setViewportSize({ width, height: mobile ? 844 : 768 });
    await checkMode(true);
    assert.match(await el('.tools').innerText(), /曲线越高，音越高/);
    const names = await axis();
    assert(names.includes('高') && names.includes('低') && !names.includes('音名'), 'simple pitch scale');
    if (mobile) assert(!await el('.digest [data-act=spot]').isVisible(), 'same range uses one listen button');
    await enter(el('[data-view=volume]'));
    assert.match(await el('.tools').innerText(), /曲线越高，声音越响/);
    const volume = await axis();
    assert(volume.includes('响') && volume.includes('轻') && !volume.includes('dB'));
    if (!mobile) {
      const chart = el('.chart');
      await chart.hover({position:{x:240,y:80}});
      assert.doesNotMatch(await chart.locator('.hover').textContent(),/dB|Hz/);
    }
    await enter(el('[data-view=pitch]'));
    for (const control of [button('听一遍'), button('循环练习'), button('回到练习')]) {
      const box = await control.boundingBox();
      assert(box && box.x >= 0 && box.x + box.width <= width && box.height >= 44, 'practice controls fit ' + width);
    }
    await enter(pro);
    await checkMode(false);
    assert((await axis()).includes('音名'));
    if (mobile) assert(await el('.digest [data-act=spot]').isVisible());
    await enter(el('[data-view=volume]'));
    assert((await axis()).includes('dB'));
    await enter(el('[data-view=pitch]'));
    await enter(basic);
  }
  const original = await range();
  await el('[data-boundary=start]').press('ArrowRight');
  await el('.digest [data-act=detail]').waitFor();
  const selected = await range();
  assert.notEqual(selected, original);
  const title = await el('.albumtop h1').textContent();
  const result = await el('.digest').elementHandle();
  const text = await result.textContent();
  const historyLength = await page.evaluate(() => history.length);
  await enter(button('听一遍'));
  await page.waitForSelector('body.running');
  const position = () => el('#progress').evaluate(n => n.valueAsNumber);
  const time = await position();
  await enter(pro);
  if (!mobile) assert(await pro.evaluate(n => n === document.activeElement));
  await page.waitForFunction(t => document.querySelector('#progress').valueAsNumber > t, time);
  assert.equal(await range(), selected);
  assert.equal(await el('.albumtop h1').textContent(), title);
  assert.equal(await result.textContent(), text);
  assert(await result.evaluate(n => n.isConnected));
  assert.equal(await page.evaluate(() => history.length), historyLength);
  await enter(el('footer [data-act=play]'));
  await enter(el('[data-act=undoSelection]'));
  assert.equal(await range(), original);
  await enter(basic);
  await enter(button('循环练习'));
  await page.waitForSelector('body.running');
  await enter(el('footer [data-act=play]'));
  await enter(button('回到练习'));
  assert.equal(await el('.feedback-page .times').textContent(), original);
  await el('.result-more [data-act=studio]:visible, header [data-act=studio]:visible').last().click();
  await el('.digest [data-act=detail]').waitFor();
  await checkMode(true);
  await enter(pro);
  await enter(el('.albumtop [data-act=sing]'));
  await enter(el('.lyTop [title="退出练唱"]'));
  await checkMode(false);
  await page.reload();
  await el('.digest [data-act=detail]').waitFor();
  await checkMode(true);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    await exercise(browser, false);
    await exercise(browser, true);
    console.log('PASS #241 studio mode, keyboard, touch, local recording and preserved playback and selection.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
