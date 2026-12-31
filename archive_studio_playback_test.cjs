// Offline browser regression. Run node archive_studio_playback_test.cjs with Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function silentWav(seconds) {
  const length = Math.round(seconds * 16000) * 2;
  const buffer = Buffer.alloc(44 + length);
  buffer.write('RIFF'); buffer.writeUInt32LE(length + 36, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16000, 24); buffer.writeUInt32LE(32000, 28);
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(length, 40);
  return { name: 'silent.wav', mimeType: 'audio/wav', buffer };
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 }, hasTouch: true, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    const el = selector => page.locator(selector);
    await el('header [data-act=studio]').click();
    await el('.ruler').waitFor();
    const once = el('.ruler [data-act=studioOnce]'), repeat = el('.ruler [data-act=studioLoop]');
    const preference = () => el('footer [data-act=loop]').getAttribute('aria-pressed');
    const clips = () => page.evaluate(() => window.clips);
    await page.evaluate(() => {
      window.clips = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.clips.push(args.slice(1));
        return start.apply(this, args);
      };
    });
    for (const [width, height] of [[1366, 768], [844, 390], [651, 720], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      for (const [button, title] of [[once, '听一遍'], [repeat, '循环练习']]) {
        await button.scrollIntoViewIfNeeded();
        assert.equal(await button.innerText(), title);
        assert.equal(await button.getAttribute('aria-label'), title);
        assert(await button.evaluate(n => {
          const r = n.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return r.height >= 44 && r.left >= 0 && r.right <= innerWidth && n.contains(hit) &&
            n.scrollWidth <= n.clientWidth + 1 && n.closest('.ruler').scrollWidth <= n.closest('.ruler').clientWidth + 1;
        }), title + ' must fit and be tappable at ' + width);
      }
    }
    assert.equal(await preference(), 'true');
    assert.equal(await el('#playScope').innerText(), '从这里听到结尾 · 顺序播放');
    await once.tap();
    assert.deepEqual(await clips(), [[15, 5]]);
    assert.equal(await once.innerText(), '暂停试听');
    await page.waitForFunction(() => +document.querySelector('#progress').value > 15.1);
    await once.tap();
    assert.equal(await once.innerText(), '继续试听');
    assert.equal(await el('body.running').count(), 0);
    await once.tap();
    const [start, duration] = (await clips()).at(-1);
    assert(start > 15 && Math.abs(start + duration - 20) < .001, 'resume inside this selection');
    await el('body:not(.running)').waitFor();
    assert.equal((await clips()).length, 2, 'one pass ends without looping or advancing the queue');
    assert.equal(await preference(), 'true');
    assert.equal(await once.innerText(), '听一遍');
    await repeat.tap();
    assert.equal(await repeat.innerText(), '暂停循环');
    await repeat.tap();
    assert.equal(await repeat.innerText(), '继续循环');
    await repeat.tap();
    await page.waitForFunction(() => window.clips.length >= 5);
    assert.deepEqual((await clips()).at(-1), [15, 5]);
    await repeat.tap();
    assert.equal(await el('body.running').count(), 0);
    await page.setViewportSize({ width: 1366, height: 768 });
    const toggle = el('footer [data-act=loop]');
    await once.click();
    for (const value of ['18.5', '16.25']) {
      await el('#progress').fill(value);
      const [offset, seconds] = (await clips()).at(-1);
      assert.equal(offset, Number(value));
      assert.equal(offset + seconds, 20);
      assert.equal(await once.innerText(), '暂停试听');
      assert.equal(await preference(), 'true');
    }
    await once.click();
    await el('.chart').press('Enter');
    assert.equal(await repeat.innerText(), '暂停循环', 'Enter uses the remembered preference');
    assert.deepEqual((await clips()).at(-1), [15, 5]);
    await once.click();
    await toggle.click();
    assert.equal(await preference(), 'false');
    assert.equal(await once.innerText(), '暂停试听');
    await toggle.click();
    assert.equal(await repeat.innerText(), '暂停循环');
    await el('.chart').press('l');
    assert.equal(await preference(), 'false');
    await el('.chart').press('Enter');
    assert.equal(await once.innerText(), '暂停试听');
    await el('.chart').press('Space');
    assert.equal(await once.innerText(), '继续试听');
    await el('.chart').press('l');
    await el('.chart').press('Enter');
    assert.equal(await repeat.innerText(), '暂停循环');
    const practice = el('.digest [data-act=practice]');
    if (await practice.count()) {
      assert.equal(await practice.innerText(), '暂停循环');
      await practice.click();
    } else await repeat.click();
    assert.equal(await repeat.innerText(), '继续循环');
    const colors = () => el('.ruler .listen').evaluateAll(buttons =>
      buttons.map(n => getComputedStyle(n).backgroundColor));
    const [other, primary] = await colors();
    assert.notEqual(other, primary);
    const spot = el('.digest [data-act=spot]');
    if (await spot.evaluate(n => n.classList.contains('same-clip'))) {
      assert.equal(await spot.isVisible(), false, 'the ruler already plays this range');
      await el('[data-layout=pro]').click();
    }
    const label = await spot.innerText();
    await spot.click();
    await el('[data-layout=beginner]').click();
    assert(await spot.isVisible(), 'an active preview remains reachable after switching back');
    assert.equal(await spot.innerText(), '暂停回听');
    assert.equal(await once.innerText(), '从头听这段');
    assert.notEqual((await colors())[0], primary);
    const [from, length] = (await clips()).at(-1);
    await page.waitForFunction(from => +document.querySelector('#progress').value > from + .12, from);
    await spot.click();
    assert.equal(await spot.innerText(), '继续回听');
    const count = (await clips()).length;
    const scope = el('#playScope');
    for (const [width, height] of [[1366,768],[390,844],[320,568]]) {
      await page.setViewportSize({width, height});
      await page.evaluate(() => window.scrollTo(0, 0));
      assert.equal(await once.getAttribute('aria-label'), '从头听这段');
      assert.equal(await once.getAttribute('title'), '从头听这段');
      assert.match(await scope.innerText(), /播放键继续/);
      if (width <= 390) assert(await el('footer .play').evaluate((n, color) => {
        const box = n.getBoundingClientRect();
        return box.width >= 44 && box.height >= 44 && getComputedStyle(n).backgroundColor === color &&
          n.contains(document.elementFromPoint(box.x + 22, box.y + 22)) &&
          box.bottom <= document.querySelector('#playScope').getBoundingClientRect().top;
      }, primary), 'the footer can resume the current preview without scrolling');
      for (const item of [once, scope]) {
        assert(await item.evaluate(n => {
          const b = n.getBoundingClientRect();
          return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight &&
            n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1;
        }));
      }
      assert.equal((await clips()).length, count);
    }
    await page.setViewportSize({width:1366, height:768});
    await el('[data-layout=pro]').click();
    assert.equal(await once.innerText(), '听一遍');
    assert.match(await scope.innerText(), /整曲模式/);
    await el('[data-layout=beginner]').click();
    assert.equal(await once.innerText(), '从头听这段');
    assert.equal((await clips()).length, count);
    await el('footer .play').press('Enter');
    const [resume, remaining] = (await clips()).at(-1);
    assert(resume > from && Math.abs(resume + remaining - from - length) < .001);
    assert.match(await scope.innerText(), /听到.*停/);
    await spot.click();
    await once.click();
    assert.deepEqual((await clips()).at(-1), [15, 5], 'restart uses the full selection');
    assert.equal(await once.innerText(), '暂停试听');
    assert.equal(await spot.innerText(), label);
    assert.equal((await colors())[0], primary);
    await once.click();
    await el('header [data-act=import]').click();
    await page.setInputFiles('#choose', silentWav(10.4));
    await page.getByRole('heading', { name: 'silent.wav' }).waitFor();
    await el('header [data-act=studio]').click();
    await el('footer [data-act=next]').click();
    await el('footer [data-act=next]').click();
    const times = () => el('.ruler .times').textContent();
    assert.equal(await times(), '00:10.00 – 00:10.40');
    await el('.digest [data-act=sentence]').click();
    assert.equal(await times(), '00:05.40 – 00:10.40');
    await el('.ruler [data-act=undoSelection]').click();
    assert.equal(await times(), '00:10.00 – 00:10.40');
    assert.deepEqual(errors, []);
    console.log('PASS #224 selection playback on desktop and touch screens');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
