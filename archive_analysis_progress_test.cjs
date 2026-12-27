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
      const send = Worker.prototype.postMessage;
      window.pending = [];
      Worker.prototype.postMessage = function(m,...args) {
        if (m.recheck && /^take-[34]$/.test(m.ctx?.source) && !window.complete) {
          const emit = p => this.dispatchEvent(new MessageEvent("message", {data:{p}}));
          const actual = [];
          this.addEventListener('message', ({data}) => {
            if (Number.isFinite(data.p)) actual.push(data.p);
          });
          window.pending.push({ emit, actual, release:() => send.call(this, m, ...args), from:m.first });
          if (window.pending.length < 3) emit(.42);
          return;
        }
        return send.call(this, m, ...args);
      };
    });
    await page.goto(url+'#cover');
    await click('#startImport');
    await el('#kind').selectOption('dry');
    await page.setInputFiles('#choose', fixture(12));
    await el('.local-result').waitFor();
    const bar = el('[role=progressbar]'), retry = el('[data-act=retryPending]');
    const listen = el('.result-actions [data-act=resultListen]');
    const value = () => bar.getAttribute('aria-valuenow');
    assert.equal(await bar.count(), 1, 'pending analysis is visible');
    assert.equal(await value(), '42');
    assert.equal(await retry.isVisible(), false);
    assert.equal(await el('body.running').count(), 0);
    await page.evaluate(() => { for (const p of [-1, 2, .39]) pending[0].emit(p); });
    assert.equal(await value(), '42', 'invalid or regressive updates');
    const span = () => el('.result-source .times').innerText();
    const first = await span();
    await click('.result-more [data-act=studio]');
    await el('.digest [role=progressbar]').waitFor();
    assert.equal(await value(), '42');
    await page.evaluate(() => pending[0].emit(.61));
    assert.equal(await value(), '61');
    await click('.albumtop [data-act=feedback]');
    assert.equal(await value(), '61');
    assert.equal(await span(), first);
    await click('.result-nav [data-act=next]');
    await page.waitForFunction(() => pending.length === 2);
    await page.evaluate(() => pending[0].emit(.97));
    assert.equal(await value(), '42', 'retired worker');
    const second = await span();
    assert.notEqual(first, second);
    await page.setViewportSize({width:320,height:700});
    assert.equal(await bar.evaluate(n => n.getAnimations({subtree:true}).length), 0);
    await retry.waitFor({timeout:12500});
    assert.equal(await page.evaluate(() => pending.length), 2, 'no automatic interruption');
    for (const button of [retry,listen]) {
      const box = await button.boundingBox();
      assert(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= 320);
    }
    await retry.press('Enter');
    await page.waitForFunction(() => pending.length === 3);
    assert.deepEqual(await page.evaluate(() => pending.map(job=>job.from)), [0,80000,80000]);
    assert.equal(await span(), second);
    await page.evaluate(() => pending[1].emit(.96));
    assert.equal(await value(), null, 'no invented percentage');
    assert.equal(await retry.isVisible(), false);
    await page.evaluate(() => pending[2].emit(.18));
    assert.equal(await value(), '18');
    await listen.press('Enter');
    await el('body.running').waitFor();
    assert.match(await listen.innerText(), /暂停/);
    await page.evaluate(() => {
      pending[2].actual.length = 0;
      pending[2].release();
    });
    await el('.result-evidence button').waitFor();
    assert.equal(await bar.count(), 0);
    assert.equal(await span(), second);
    const values = await page.evaluate(() => pending[2].actual);
    assert(values.some(p => p > 0 && p < 1) && values.at(-1) === 1, 'real section engine provides progress');
    assert.match(await listen.innerText(), /暂停/);
    assert(await listen.evaluate(n => n === document.activeElement), 'keep keyboard focus on listen');
    await page.keyboard.press('Enter');
    await el('body:not(.running)').waitFor();
    await page.evaluate(() => pending[2].emit(.99));
    assert.equal(await bar.count(), 0, 'completion is final');
    await click('header [data-act=cover]');
    await click('#startImport');
    await page.setInputFiles('#choose', {...fixture(4),name:'另一段合成练习.wav'});
    await page.waitForFunction(() => pending.length === 4);
    await page.evaluate(() => { pending[3].emit(.21); pending[2].emit(.98); });
    assert.equal(await value(), '21');
    await page.evaluate(() => pending[3].release());
    await el('.result-evidence button').waitFor();
    assert.equal(await bar.count(), 0);
    console.log('PASS actual progress, held and retired workers, retry, playback, keyboard and narrow layout');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
