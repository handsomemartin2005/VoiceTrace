// Offline Playwright regression with the actual local import and section Workers.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { note } = require('./probes.cjs');

function fixture(duration, blocks = []) {
  const size = Math.round(duration * 16000) * 2;
  const buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF'); buffer.writeUInt32LE(size + 36, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16000, 24); buffer.writeUInt32LE(32000, 28);
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(size, 40);
  blocks.forEach((kind, i) => {
    if (!kind) return;
    const pcm = note(kind, 392);
    for (let n = 0; n < pcm.length && n + i * 80000 < size / 2; n++)
      buffer.writeInt16LE(Math.round(30000 * pcm[n]), 44 + 2 * (n + i * 80000));
  });
  return { name: 'fixture.wav', mimeType: 'audio/wav', buffer };
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'],
  });
  try {
    const page = await browser.newPage({ viewport: {width: 1366, height: 768}, reducedMotion: 'reduce', hasTouch: true });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(20000);
    await page.route(/^https?:/, route => route.abort());
    await page.addInitScript(() => {
      // Keep the real engine. Only delay or fail the recommendation's reply,
      // independently of import and manual selection Workers.
      window.requests = [];
      window.checked = [];
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...rest) {
        if (message.recheck && /^take-/.test(message.ctx?.source)) window.checked.push([message.first, message.x.length]);
        if (message.ctx?.source?.startsWith('practice-pick-')) {
          window.requests.push([message.first, message.x.length]);
          const deliver = this.onmessage;
          if (window.probeMode === 'fail') {
            queueMicrotask(() => deliver({data: {error: 'test probe failure'}}));
            return;
          }
          if (window.probeMode === 'hold') this.onmessage = e => {
            if (e.data.out) window.release = () => deliver(e);
            else deliver(e);
          };
        }
        return send.call(this, message, ...rest);
      };
    });
    const el = selector => page.locator(selector);
    const times = () => el('.feedback-page .times').textContent();
    const picker = el('.practice-pick'), listen = el('[data-pick=listen]'), loop = el('[data-pick=loop]');
    const clips = () => page.evaluate(() => window.clips);
    const requests = () => page.evaluate(() => window.requests);
    async function open(input, mode = 'dry', probeMode = '') {
      await page.goto('about:blank');
      await page.goto(pathToFileURL(__dirname + '/index.html').href);
      await page.evaluate(mode => { window.probeMode = mode; }, probeMode);
      await el('#startImport').click();
      await page.selectOption('#kind', mode);
      await page.setInputFiles('#choose', input);
      await el('.feedback-page').waitFor();
      await page.evaluate(() => {
        window.clips = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          window.clips.push(args.slice(1));
          return start.apply(this, args);
        };
      });
    }
    await open(fixture(15.4, [null, 'steady', 'hard', 'hard']));
    await listen.waitFor();
    assert.equal(await times(), '00:10.00 – 00:15.00', 'skip the untouched silent opening');
    await el('.feedback-page [data-act=detail]').first().waitFor({state: 'attached'});
    assert.deepEqual(await clips(), [], 'recommendations never autoplay');
    assert.match(await picker.innerText(), /00:10.*00:15/);
    assert.match(await picker.innerText(), /突然|变重|变响/);
    assert.doesNotMatch(await picker.innerText(), /最差|错了|Hz|dB|谐波/);
    assert.deepEqual(await requests(), [[80000, 80000], [160000, 80000]], 'skip silence and a sub-second tail');
    const undo = picker.getByRole('button', {name: '回到开头'});
    await undo.waitFor();
    assert.match(await picker.innerText(), /已跳过开头/);
    for (const [width, height] of [[1366,768], [844,390], [390,844], [320,568]]) {
      await page.setViewportSize({width, height});
      await picker.scrollIntoViewIfNeeded();
      assert(await picker.evaluate(panel => {
        const box = panel.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth + 1 && panel.scrollWidth <= panel.clientWidth + 1 &&
          [...panel.querySelectorAll('button')].every(button => {
            const r = button.getBoundingClientRect();
            return r.height >= 44 && button.scrollWidth <= button.clientWidth + 1 &&
              button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          });
      }), 'practice controls at width ' + width);
    }
    await undo.tap();
    assert.equal(await times(), '00:00.00 – 00:05.00');
    assert.equal(await undo.count(), 0);
    assert.deepEqual(await clips(), []);
    assert.equal(await listen.innerText(), '试听推荐');
    await listen.tap();
    assert.match(await picker.innerText(), /正在练这段/);
    assert.equal(await times(), '00:10.00 – 00:15.00');
    assert.deepEqual(await clips(), [[10, 5]]);
    assert.equal(await listen.innerText(), '暂停试听');
    await listen.tap();
    assert.equal(await listen.innerText(), '继续试听');
    await loop.tap();
    assert.deepEqual((await clips()).at(-1), [10, 5]);
    assert.equal(await loop.innerText(), '暂停循环');
    await page.waitForFunction(() => window.clips.length >= 3);
    assert.deepEqual((await clips()).at(-1), [10, 5]);
    await loop.tap();
    assert.equal(await el('body.running').count(), 0);
    await page.setViewportSize({width: 1366, height: 768});
    await listen.click();
    await listen.click();
    const studio = el('.feedback-page [data-act=studio], header [data-act=studio]:visible').first();
    await studio.click();
    const spot = el('.digest [data-act=spot]');
    await spot.waitFor();
    assert.doesNotMatch(await spot.innerText(), /继续/);
    await spot.click();
    const [from, duration] = (await clips()).at(-1);
    assert(from >= 10 && from + duration <= 15 && duration < 5, 'review the event, not the paused whole selection');

    // Release a real recommendation while the user is aiming at a control.
    const positions = () => page.evaluate(() =>
      ['.result-trace', '[data-act=resultListen]', '.result-retry', '.result-more [data-act=studio]']
        .map(s => document.querySelector(s).getBoundingClientRect().top));
    const animation = () => picker.evaluate(p => getComputedStyle(p).animationName);
    for (const [width, height] of [[1366,768], [390,844]]) {
      await page.setViewportSize({width, height});
      await open(fixture(10, ['steady', 'hard']), 'dry', 'hold');
      await page.waitForFunction(() => !!window.release);
      await page.evaluate(() => document.fonts.ready);
      await el('.result-evidence button').waitFor();
      const target = el('.result-actions [data-act=resultListen]');
      await target.focus();
      const before = await positions();
      const box = await target.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.evaluate(() => window.release());
      await listen.waitFor();
      assert.deepEqual(await positions(), before, 'stable practice targets at ' + width);
      assert(await target.evaluate(b => b.matches(':hover:focus')));
      assert.equal(await times(), '00:00.00 – 00:05.00', 'never replace an audible opening');
      assert.equal(await undo.count(), 0);
      assert.deepEqual(await clips(), []);
      assert.equal(await animation(), 'none');
    }
    await page.emulateMedia({reducedMotion: 'no-preference'});
    assert.equal(await animation(), 'pick-reveal');
    await page.evaluate(() => document.body.classList.add('quiet'));
    assert.equal(await animation(), 'none');
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.setViewportSize({width: 1366, height: 768});

    // A normal five-second first phrase need not be presented or processed
    // twice just because the take also has a few seconds of silence.
    await open(fixture(8, ['steady']));
    await el('.result-actions [data-act=resultLoop]').waitFor();
    await picker.waitFor({state:'hidden'});
    assert.deepEqual(await requests(), [], 'no duplicate analysis for the same take and samples');
    assert.deepEqual(await page.evaluate(() => checked.filter(([start]) => start === 0)), [[0,80000]]);
    const beforeChange = await page.evaluate(() => checked.length);
    await el('.result-nav [data-act=next]').click();
    await listen.waitFor();
    assert.match(await picker.innerText(), /适合跟唱/);
    await listen.click();
    assert.deepEqual((await clips()).at(-1), [0,5]);
    assert(await listen.isVisible(), 'the playing control stays reachable');
    await listen.click();
    assert.equal(await el('body.running').count(), 0);
    assert.equal(await page.evaluate(() => checked.length), beforeChange + 2, 'manual selections still run fresh checks');

    await open(fixture(30, Array(6).fill('steady')));
    await picker.waitFor({state:'hidden'});
    const spans = await requests();
    assert.equal(spans.length, 3, 'one selection plus three additional candidates');
    assert(spans.every(([first]) => first > 0));
    assert(spans.every(([first, length]) => first % 80000 === 0 && length <= 80000));
    assert(spans.at(-1)[0] >= 320000, 'include late material');
    await page.keyboard.press('ArrowRight');
    assert.equal(await times(), '00:05.00 – 00:10.00');
    await listen.waitFor();
    assert.match(await picker.innerText(), /适合跟唱/);
    assert.deepEqual(await clips(), []);

    for (const [input, mode] of [[fixture(.4, ['hard']), 'dry'], [fixture(5), 'dry'], [fixture(4.9, ['steady']), 'dry'], [fixture(5, ['hard']), 'mix']]) {
      await open(input, mode);
      assert.equal(await picker.count(), 0);
      assert.deepEqual(await requests(), []);
    }
    const sample = fixture(10, [null, 'hard']);
    await open(sample, 'dry', 'fail');
    await el('.feedback-page [data-act=detail]').first().waitFor({state: 'attached'});
    assert.equal((await requests()).length, 1);
    assert.equal(await picker.count(), 0);
    await page.keyboard.press('ArrowRight');
    assert.equal(await times(), '00:05.00 – 00:10.00', 'manual selection survives probe failure');
    for (const interaction of ['select', 'play', 'pause', 'seek', 'dialog', 'replace']) {
      await open(sample, 'dry', 'hold');
      await page.waitForFunction(() => !!window.release);
      if (interaction === 'replace') {
        await el('header [data-act=import]').click();
        await page.setInputFiles('#choose', fixture(.5));
        await el('#popup').waitFor({state: 'hidden'});
        await page.evaluate(() => window.release());
        assert.equal(await picker.count(), 0, 'late results cannot reappear on a new recording');
      } else if (interaction === 'dialog' || interaction === 'seek' || interaction === 'pause') {
        if (interaction === 'dialog') {
          await el('.feedback-page [data-act=detail]').first().click();
          await page.keyboard.press('Escape');
        } else if (interaction === 'seek') {
          await el('#progress').evaluate(slider => {
            slider.value = '2';
            slider.dispatchEvent(new Event('input', {bubbles:true}));
          });
        } else {
          await el('.feedback-page h1').click();
          await page.keyboard.press('Space');
          await page.keyboard.press('Space');
        }
        const position = await el('#progress').inputValue(), before = await clips();
        await page.evaluate(() => window.release());
        await listen.waitFor();
        assert.equal(await times(), '00:00.00 – 00:05.00', interaction + ' retains the initial selection');
        assert.equal(await el('#progress').inputValue(), position);
        assert.deepEqual(await clips(), before);
      } else {
        await el('.feedback-page h1').click();
        await page.keyboard.press(interaction === 'play' ? 'Space' : 'ArrowRight');
        const before = await clips();
        await page.evaluate(() => window.release());
        assert.deepEqual(await clips(), before);
        if (interaction === 'play') {
          assert.equal(await el('body.running').count(), 1);
          assert.equal(await times(), '00:00.00 – 00:05.00');
          await listen.waitFor();
        } else {
          assert.equal(await times(), '00:05.00 – 00:10.00');
          assert.equal(await picker.count(), 0, 'manual selection cancels the pending pick');
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS #239 practice pick');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
