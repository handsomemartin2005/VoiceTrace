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
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * (t < 5 ? 440 : 220) * t)), 44 + i * 2);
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
      window.heard = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(when, first, length) {
        if (length && this.context instanceof AudioContext) {
          window.lastBuffer = this.buffer;
          heard.push({ first, length, speed:this.playbackRate.value });
        }
        return start.apply(this,arguments);
      };
    });
    const speed = el('[data-act=resultSpeed]'), label = el('.result-rate');
    const count = () => page.evaluate(() => heard.length);
    const last = () => page.evaluate(() => heard.at(-1));
    const take = async () => {
      await click('#startImport');
      await page.setInputFiles('#choose',fixture(10));
      await el('#popup').waitFor({state:'hidden'});
      await speed.waitFor();
    };
    const back = () => click('header [data-act=cover]');
    const hear = async () => {
      await click('[data-act=resultLoop]');
      await el('body.running').waitFor();
      await click('[data-act=resultLoop]');
      return last();
    };
    // Render the player's actual buffer, offset and rate offline. The graph alone
    // cannot reveal whether a singer hears a transposed note.
    const checkPitch = async expected => {
      const playback = await hear();
      const measured = await page.evaluate(async ({first, length, speed}) => {
        const ac = new OfflineAudioContext(1, Math.round(length / speed * 16000), 16000);
        const node = ac.createBufferSource();
        node.buffer = window.lastBuffer;
        node.playbackRate.value = speed;
        node.connect(ac.destination);
        node.start(0, first, length);
        const y = (await ac.startRendering()).getChannelData(0), crossings = [];
        for (let i = 16000; i < y.length - 16000; i++)
          if (y[i - 1] < 0 && y[i] >= 0) crossings.push(i);
        return (crossings.length - 1) * 16000 / (crossings.at(-1) - crossings[0]);
      }, playback);
      assert(Math.abs(measured / expected - 1) < .01, measured + ' Hz');
      assert.equal(playback.first, 0);
      assert(Math.abs(playback.length / playback.speed - 5 / .75) <= 1 / 16000);
      console.log('slow playback', expected, 'Hz ->', measured.toFixed(2), 'Hz');
    };
    await page.goto(url+'#cover');
    await take();
    await speed.focus();
    await page.keyboard.press('Enter');
    assert.equal(await count(),0);
    assert.equal(await el('#rate').inputValue(),'0.75');
    await checkPitch(440);
    await click('.result-nav [data-act=next]');
    await el('.result-evidence button').waitFor();
    await checkPitch(220);
    await back();
    await click('#startImport');
    await page.keyboard.press('Escape');
    await el('#popup').waitFor({state:'hidden'});
    assert.equal(await el('#rate').inputValue(),'0.75','cancel does not replace the take');
    await take();
    assert.equal((await hear()).speed,1,'new audio should not inherit a one-off slow audition');
    assert(await label.isHidden());
    await page.setViewportSize({width:320,height:670});
    await speed.click();
    assert.match(await label.innerText(),/0.75.*保持.*音高/);
    assert.match(await label.innerText(),/录音/);
    assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1));
    await click('header [data-act=settings]');
    await el('#prefRate').selectOption('1.25');
    await page.keyboard.press('Escape');
    assert.match(await label.innerText(),/1.25.*高/);
    await back();
    await take();
    assert.equal((await hear()).speed,1.25,'respect explicit player speed when changing tracks');
    await speed.click();
    assert.equal(await el('#rate').inputValue(),'1');
    assert(await label.isHidden());
    assert.equal(await count(),4,'changing speed and switching tracks never start extra audio');
    await page.setViewportSize({width:1366,height:768});
    await click('[data-act=resultMore]');
    await el('#rate').selectOption('0.5');
    await click('[data-act=resultMore]');
    await back();
    await take();
    assert.equal((await hear()).speed,.5,'player choice persists, too');
    console.log('PASS temporary slow playback, same-take sections, cancel, new track, explicit speed and keyboard');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
