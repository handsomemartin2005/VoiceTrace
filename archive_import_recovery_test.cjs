// Offline browser regression. Only synthetic test input is used.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function fixture(seconds = 1.9) {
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
      viewport:{width:320,height:568}, reducedMotion:'reduce', hasTouch:true
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(20000);
    await page.route(/^https?:/, r => { errors.push('unexpected network request'); return r.abort(); });
    const el = s => page.locator(s).first(), click = s => el(s).click();
    const url = pathToFileURL(__dirname + '/index.html').href;
    await page.addInitScript(() => {
      const ctl = window.testImport = { jobs: [], decodes: 0, mics: [], hold: true };
      const decode = BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData = function (...args) {
        ctl.decodes++;
        return decode.apply(this, args);
      };
      // Only intercept the initial analysis. Section and comparison jobs run normally.
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, ...args) {
        if (m.x && !m.recheck && !m.enhance) {
          const emit = data => this.dispatchEvent(new MessageEvent('message', {data}));
          ctl.jobs.push({emit, input:m.x, mode:m.mode});
          if (ctl.hold) return;
        }
        return send.call(this, m, ...args);
      };
      Object.defineProperty(navigator, 'mediaDevices', { configurable:true, value:{
        async getUserMedia() {
          const ctx = new AudioContext();
          await ctx.resume();
          const out = ctx.createMediaStreamDestination(), wave = ctx.createOscillator();
          wave.connect(out);
          wave.start();
          ctl.mics.push(out.stream.getAudioTracks()[0]);
          return out.stream;
        },
      }});
    });
    const retry = el('#retryImport'), kind = el('#kind'), status = el('#upload');
    const job = n => page.waitForFunction(n => testImport.jobs.length >= n, n);
    const reply = data => page.evaluate(data => testImport.jobs.at(-1).emit(data), data);
    const fits = async () => {
      const r = await retry.boundingBox();
      assert(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= 320 && r.y + r.height <= 568);
      assert(await retry.evaluate(b => document.activeElement === b));
    };
    await page.goto(url);
    await click('#startImport');
    await kind.selectOption('mix');
    await page.setInputFiles('#choose', fixture());
    await job(1);
    await reply({p:.47});
    await reply({p:.12});
    assert.match(await status.innerText(), /47%/);
    await reply({});
    await fits();
    assert.equal(await kind.isEnabled(), true);
    assert.match(await status.innerText(), /不用重新选/);
    assert.equal(await el(".drop .btn.solid").getAttribute("id"), "retryImport");
    for (const bad of [{p:1.5}, {out:{frames:[]}}, null, {error:'internal'}, {out:{frames:[null]}}]) {
      const n = await page.evaluate(() => testImport.jobs.length);
      await retry.press('Enter');
      await job(n + 1);
      assert.equal(await kind.isDisabled(), true);
      await page.evaluate(() => testImport.jobs[0].emit({error:'retired'}));
      assert.equal(await retry.isVisible(), false);
      await reply(bad);
      await fits();
      assert.doesNotMatch(await status.innerText(), /150%|internal/);
    }
    await page.evaluate(() => { testImport.hold = false; });
    await retry.tap();
    await el('.result-evidence button').waitFor();
    assert.match(await el('.local-result').innerText(), /伴奏/);
    assert(await page.evaluate(() => testImport.decodes === 1 && testImport.jobs.every(
      j => j.input === testImport.jobs[0].input && j.mode === 'mix')));
    await page.goto('about:blank');
    await page.goto(url);
    await click('#startImport');
    const failFile = async n => {
      await page.setInputFiles('#choose', fixture());
      await job(n);
      await reply({error:'synthetic'});
      await retry.waitFor();
    };
    await failFile(1);
    await kind.selectOption('mix');
    assert.equal(await retry.count(), 0);
    assert.equal(await el('.drop .btn.solid').getAttribute('data-act'), 'pick');
    await failFile(2);
    await el('#importTarget [value=home]').check();
    assert.equal(await retry.count(), 0, 'a new destination retires the old retry');
    await failFile(3);
    await failFile(4);
    await page.keyboard.press('Escape');
    assert.equal(await retry.count(), 0);
    await click('#startRecord');
    await el('#quickFinish').waitFor();
    await page.waitForTimeout(2200);
    await click('#quickFinish');
    await job(5);
    await reply({error:'synthetic'});
    await fits();
    assert.match(await status.innerText(), /不用再唱/);
    await page.evaluate(() => { testImport.hold = false; });
    await retry.press('Enter');
    await el('.result-evidence button').waitFor();
    assert.match(await el('.local-result').innerText(), /清唱录音 1/);
    assert(await page.evaluate(() => testImport.mics.length === 1 && testImport.mics[0].readyState === 'ended' &&
      testImport.decodes === 5 && testImport.jobs.length === 6 && testImport.jobs[4].input === testImport.jobs[5].input));
    assert.deepEqual(errors, []);
    console.log('PASS first-pass validation, stale replies, cancellation, retained samples, tap, keyboard and mic retry');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
