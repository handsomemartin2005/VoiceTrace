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
      const send = Worker.prototype.postMessage, play = AudioBufferSourceNode.prototype.start;
      window.checked = [];
      window.clips = [];
      Worker.prototype.postMessage = function(m, ...args) {
        if (m.recheck && m.ctx?.source === 'take-3') checked.push([m.first, m.x.length]);
        return send.call(this, m, ...args);
      };
      AudioBufferSourceNode.prototype.start = function(when, offset, duration) {
        if (duration) {
          window.clipPlayed = [offset,duration];
          if (this.context instanceof AudioContext) clips.push(window.clipPlayed);
        }
        return play.apply(this,arguments);
      };
    });
    const next = el('.result-nav [data-act=next]'), prev = el('.result-nav [data-act=prev]');
    const digest = el('.result-evidence button');
    const getJobs = () => page.evaluate(() => checked);
    const label = () => el('.result-nav span').innerText();
    const times = () => el('.result-source .times').innerText();
    async function load(samples, silent = false) {
      await page.goto('about:blank');
      await page.goto(url);
      await click('#startImport');
      const file = fixture(samples/16000);
      if (silent) file.buffer.fill(0,44);
      await page.setInputFiles('#choose',file);
      await digest.waitFor();
    }
    await load(80080);
    assert(await next.isDisabled(), 'a five-millisecond tail is not a second selection');
    assert(await prev.isDisabled());
    assert.deepEqual(await getJobs(),[[0,80080]], 'first recommendation reuses the full selection');
    await click('[data-act=resultListen]');
    const heard = await page.evaluate(() => clipPlayed);
    assert(Math.abs(heard[0])<1e-5 && Math.abs(heard[1]-5.005)<1/16000);
    await click('[data-act=resultListen]');
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await getJobs(),[[0,80080]], 'end of track does not restart analysis');
    await page.setViewportSize({width:320,height:568});
    await load(160159);
    await next.click();
    await digest.waitFor();
    assert.equal(await label(),'第 2 段 / 2');
    assert(await next.isDisabled() && await prev.isEnabled());
    assert.deepEqual((await getJobs()).at(-1), [80000,80159]);
    const count = (await getJobs()).length;
    await page.keyboard.press('ArrowRight');
    assert.equal((await getJobs()).length,count);
    await page.keyboard.press('ArrowLeft');
    await digest.waitFor();
    assert.equal(await times(),'00:00.00 – 00:05.00');
    await load(80160);
    assert(await next.isEnabled(), 'exactly ten milliseconds can stand alone');
    await next.click();
    assert.match(await label(), /收尾/);
    assert.equal(await times(),'00:05.00 – 00:05.01');
    assert.match(await el('.result-top p').innerText(), /前一秒/);
    assert(await next.isDisabled() && await prev.isEnabled());
    await prev.click();
    await digest.waitFor();
    assert.equal(await times(),'00:00.00 – 00:05.00');
    assert(await el('.result-nav').evaluate(n => n.scrollWidth <= n.clientWidth + 1));
    const listen = el('.result-actions [data-act=resultListen]');
    const loop = el('.result-actions [data-act=resultLoop]');
    const plays = () => page.evaluate(() => clips);
    const checkLast = async (a, b) => {
      const [start, length] = (await plays()).at(-1);
      assert(Math.abs(start - a) < 1/16000 && Math.abs(start + length - b) < 1/16000,
        JSON.stringify([start, length, a, b]));
    };
    assert.deepEqual(await plays(), [], 'navigating while idle does not start playback');
    for (const [samples, repeat] of [[83200,false], [80160,true], [95840,false]]) {
      await load(samples);
      await el('.practice-pick [data-pick]').waitFor({state:'attached'});
      await (repeat ? loop : listen).click();
      if (repeat) await page.keyboard.press('ArrowRight');
      else await next.click();
      await checkLast(4, samples/16000);
      assert.match(await listen.innerText(), /暂停/);
      assert.equal((await plays()).length, 2);
      if (samples === 83200) {
        await listen.click();
        assert.match(await listen.innerText(), /继续/);
        await listen.click();
        const resumed = (await plays()).at(-1);
        assert(resumed[0] >= 4 && Math.abs(resumed[0] + resumed[1] - 5.2) < 1/16000);
      }
      const beforeEnd = (await plays()).length;
      await page.waitForFunction(() => !document.querySelector('.result-actions [data-act=resultListen]').hasAttribute('data-playing'));
      assert.equal((await plays()).length, beforeEnd, 'a short ending must not repeat');
      await prev.click();
      assert.equal((await plays()).length, beforeEnd);
    }
    await page.setViewportSize({width:1366,height:768});
    for (const repeat of [false,true]) {
      await load(192000);
      await (repeat ? loop : listen).click();
      await next.click();
      await checkLast(5, 10);
      await digest.waitFor();
      const control = repeat ? loop : listen;
      assert.match(await control.innerText(), /暂停/);
      if (!repeat) {
        await page.waitForFunction(() => !document.querySelector('.result-actions [data-act=resultListen]').hasAttribute('data-playing'));
        assert.equal((await plays()).length, 2, 'listening once stays once after navigation');
      } else {
        await page.waitForFunction(() => clips.length >= 3);
        await checkLast(5, 10);
        await control.click();
        assert.match(await control.innerText(), /继续/);
        const pausedAt = (await plays()).length;
        await prev.click();
        assert.equal((await plays()).length, pausedAt, 'switching while paused stays silent');
      }
    }
    await page.setViewportSize({width:320,height:568});
    await load(166400);
    await next.click();
    await digest.waitFor();
    await next.click();
    assert.equal(await times(),'00:10.00 – 00:10.40');
    await click('[data-act=resultExpand]');
    await digest.waitFor();
    assert.equal(await times(),'00:05.40 – 00:10.40');
    await load(96000);
    await next.click();
    await digest.waitFor();
    assert.equal(await times(),'00:05.00 – 00:06.00');
    assert.equal(await label(),'第 2 段 / 2');
    await load(86400, true);
    assert.match(await label(),/下一段是收尾/);
    assert.equal(await el('.result-actions [data-act=next]').count(), 0, 'do not suggest a short tail as a new phrase');
    assert.doesNotMatch(await el('.result-top p').innerText(), /换下一段/);
    assert(await next.isEnabled(), 'manual navigation is still available');
    await next.click();
    assert.equal(await times(),'00:05.00 – 00:05.40');
    await load(6400);
    assert(await next.isDisabled() && await prev.isDisabled());
    assert.doesNotMatch(await label(),/收尾/);
    console.log('PASS 5s and 10s tails, exact sample ownership, playback, arrows, recommendation reuse and short clips');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
