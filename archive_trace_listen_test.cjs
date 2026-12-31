// Offline browser regression. Only synthetic test input is used.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function fixture(seconds = 4) {
  const frames = Math.round(seconds * 16000), wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    const t = i / 16000;
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * (220 + 12 * t) * t)), 44 + i * 2);
  }
  return { name: '合成练习' + '.wav', mimeType: 'audio/wav', buffer: wav };
}

(async () => {
  const browser = await chromium.launch({
    channel:process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args:['--mute-audio'], chromiumSandbox: process.platform === 'win32',
  });
  try {
    const page = await browser.newPage({
      viewport:{width:1366,height:768}, reducedMotion:'reduce', hasTouch:true
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(14000);
    await page.route(/^https?:/, r => { errors.push('unexpected network request'); return r.abort(); });
    const el = s => page.locator(s).first(), click = s => el(s).click();
    const url = pathToFileURL(__dirname + '/index.html').href;
    await page.addInitScript(() => {
      window.calls = [];
      window.played = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, ...args) {
        if (m.recheck) calls.push(m.first);
        return post.call(this,m,...args);
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
        if (duration) played.push([offset, duration]);
        return start.apply(this,arguments);
      };
    });
    const slider = el('.result-plot [role=slider]');
    const current = () => page.evaluate(() => played);
    const jobs = () => page.evaluate(() => calls.length);
    await page.goto(url + '#cover');
    await click('#startImport');
    await page.setInputFiles('#choose',fixture(10.4));
    await el('.result-evidence button').waitFor();
    await click('.result-nav [data-act=next]');
    await el('.result-evidence button').waitFor();
    const before = await jobs(), location = el('.local-result .times');
    assert.equal(await location.innerText(),'00:05.00 – 00:10.00');
    assert(await slider.isVisible(), 'a seek control should sit on the curve');
    assert.equal(await slider.getAttribute('aria-valuemin'),'5');
    const checkScale = async () => {
      assert(await el('.result-scale').evaluate(scale => {
        const tip = scale.querySelector('.trace-tip');
        const boxes = [...scale.children].map(n => n.getBoundingClientRect());
        return getComputedStyle(tip).fontFamily === getComputedStyle(scale.closest('.result-card')).fontFamily &&
          boxes.every((box, i) => box.left >= 0 && box.right <= innerWidth &&
            (!i || box.left >= boxes[i-1].right - .5)) && scale.scrollWidth <= scale.clientWidth + 1;
      }), 'hint follows the local UI type and fits between both times');
    };
    await checkScale();
    await page.evaluate(() => document.fonts.ready);
    const checkClock = () => slider.evaluate(s => {
      const t = s.querySelector('time'), lines = document.createRange();
      lines.selectNodeContents(t);
      const plot = s.getBoundingClientRect(), box = t.getBoundingClientRect();
      return lines.getClientRects().length === 1 && box.left >= plot.left && box.right <= plot.right;
    });
    for (const width of [1366,390,320]) {
      await page.setViewportSize({width,height:690});
      await slider.scrollIntoViewIfNeeded();
      for (const key of ['Home','End']) {
        await slider.press(key);
        assert(await checkClock(), 'single line clock at ' + key + ' on ' + width);
      }
      await slider.press('Escape');
      const box = await slider.boundingBox();
      await page.mouse.move(box.x + box.width - 1, box.y + 14);
      assert(await checkClock(), 'pointer at right edge');
      await page.mouse.move(2,2);
    }
    assert.equal((await current()).length,0, 'positioning does not play audio');
    assert.equal(await jobs(),before);
    await page.setViewportSize({width:1366,height:768});
    const motion = selector => el('.result-plot ' + selector).evaluate(n => getComputedStyle(n).animationName);
    assert.equal(await motion('svg path'), 'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await motion('svg path'), 'trace-draw');
    assert.doesNotMatch(await motion('svg'), /trace-draw/, 'leave recording feedback on its own layer');
    await page.emulateMedia({reducedMotion:'reduce'});
    const box = await slider.boundingBox();
    const point = fraction => [box.x + fraction * box.width, box.y + .5 * box.height];
    await page.mouse.move(...point(.1));
    await page.mouse.down();
    await page.mouse.move(...point(.55),{steps:12});
    assert.deepEqual(await current(),[]);
    assert.match(await el('.result-plot time').innerText(),/00:07/);
    await page.mouse.up();
    const [offset,duration] = (await current())[0];
    assert(Math.abs(offset-7.75)<.04 && Math.abs(offset+duration-10)<.0001);
    await click('[data-act=resultListen]');
    assert(!await el('body.running').count());
    await slider.focus();
    for(const key of ['Home','ArrowRight','ArrowRight']) await page.keyboard.press(key);
    assert.equal((await current()).length,1);
    await page.keyboard.press('Enter');
    assert.deepEqual((await current()).at(-1),[5.2,4.8]);
    await page.keyboard.press('Space');
    assert(!await el('body.running').count());
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    assert.equal((await current()).length,2);
    assert.equal(await jobs(),before);
    assert.equal(await location.innerText(),'00:05.00 – 00:10.00');
    // Hovering a later point must not pin the cursor when playing from
    // elsewhere. The active keyboard preview still wins until dismissed.
    for (const key of ['Enter', 'Space']) {
      await click('.result-top h1');
      await page.mouse.move(...point(.85));
      assert.equal(await el('.trace-seek.preview').count(), 1);
      assert.match(await el('.trace-seek time').innerText(), /00:09/);
      await page.keyboard.press(key);
      await el('body.running').waitFor();
      await page.waitForFunction(() => +document.querySelector('#progress').value > 5.15);
      const snapshot = await slider.evaluate(s => ({
        time: +document.querySelector('#progress').value,
        cursor: 5 + parseFloat(s.parentElement.querySelector('i').style.left) / 20,
        label: s.querySelector('time').textContent,
        preview: s.classList.contains('preview'),
      }));
      assert.equal(snapshot.preview, false);
      assert(Math.abs(snapshot.time - snapshot.cursor) < .011);
      assert(Math.abs(Number(snapshot.label.split(':')[1]) - snapshot.cursor) < .011);
      await slider.press('End');
      assert.equal(await el('.trace-seek.preview').count(), 1);
      await page.keyboard.press('Escape');
      assert.equal(await el('.trace-seek.preview').count(), 0);
      await page.keyboard.press('Space');
      assert(!await el('body.running').count());
    }
    assert.equal(await jobs(), before);
    for (const width of [390,320]) {
      await page.setViewportSize({width,height:690});
      await slider.scrollIntoViewIfNeeded();
      await checkScale();
      const r = await slider.boundingBox();
      await page.touchscreen.tap(r.x+r.width*.28,r.y+r.height*.5);
      await el('body.running').waitFor();
      const [t,d] = (await current()).at(-1);
      assert(Math.abs(t-6.4)<.045 && Math.abs(t+d-10)<.0001);
      assert(await checkClock(), 'single line during touch playback');
      assert(await el('.result-plot').evaluate(plot => {
        const t=plot.querySelector('time').getBoundingClientRect();
        return t.width > 0 && t.x>=0 && t.right<=innerWidth && document.body.scrollWidth<=innerWidth+1;
      }));
      await click('[data-act=resultListen]');
    }
    assert.equal(await jobs(),before);
    const saved = (await current()).length;
    await slider.scrollIntoViewIfNeeded();
    const r = await slider.boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + 15);
    await page.evaluate(() => {
      const slider = document.querySelector('.result-plot [role=slider]');
      slider.addEventListener('pointerdown', e => { window.lastPointer=e.pointerId; }, {once:true});
    });
    await page.mouse.down();
    await slider.evaluate(s=>s.dispatchEvent(new PointerEvent('pointercancel',{pointerId:window.lastPointer})));
    await page.mouse.up();
    assert.equal((await current()).length,saved);
    await click('.result-nav [data-act=next]');
    await el('.result-evidence button').waitFor();
    assert.equal(await location.innerText(),'00:10.00 – 00:10.40');
    await slider.focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    const [s,d] = (await current()).at(-1);
    assert(s===10 && Math.abs(d-.4)<.0001);
    await el('body.running').waitFor({state:'hidden'});
    assert.equal((await current()).length,saved+1);
    console.log('PASS curve audition, drag, cancellation, exact bounds, keyboard, touch and no analysis on seek');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
