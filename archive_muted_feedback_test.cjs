// Offline browser regression. Only synthetic test input is used.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function fixture(seconds = 4, steady = false) {
  const frames = Math.round(seconds * 16000), wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    const t = i / 16000;
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * (steady ? 220 : 220 + 12 * t) * t)), 44 + i * 2);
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
      const post = Worker.prototype.postMessage;
      const connect = AudioNode.prototype.connect, start = AudioBufferSourceNode.prototype.start;
      window.starts = window.jobs = 0;
      Worker.prototype.postMessage = function(m, ...rest) {
        if (m.recheck) jobs++;
        return post.call(this, m, ...rest);
      };
      AudioNode.prototype.connect = function(dest,...rest) {
        if (this instanceof AudioBufferSourceNode && dest instanceof GainNode) window.output = dest.gain;
        return connect.call(this, dest, ...rest);
      };
      AudioBufferSourceNode.prototype.start = function(...args) {
        if (this.context instanceof AudioContext) starts++;
        return start.apply(this, args);
      };
    });
    const back = el('.result-unmute');
    const mute = el('footer [data-act=mute]'), vol = el('#vol');
    const listen = el('.result-actions [data-act=resultListen]');
    const counts = () => page.evaluate(() => [starts, jobs]);
    async function take(seconds, silence = false, steady = false) {
      await click('#startImport');
      const file = fixture(seconds, steady);
      if (silence) file.buffer.fill(0,44);
      await page.setInputFiles('#choose',file);
      await el('.result-evidence button').waitFor();
    }
    await page.goto(url);
    const previous = await vol.inputValue();
    await mute.press('Enter');
    await take(4);
    assert(await back.isVisible(), 'a folded player still needs a visible way out of mute');
    assert.match(await back.innerText(), /声迹已静音/);
    assert((await back.innerText()).includes(Math.round(previous*100)+'%'));
    assert.equal(await vol.inputValue(),'0');
    assert(!await mute.isVisible());
    const ready = await counts();
    await listen.click();
    await page.waitForFunction(() => window.output && output.value === 0);
    await back.press('Enter');
    await page.waitForFunction(() => output.value > .001);
    assert.equal(await vol.inputValue(),previous);
    assert.equal(await mute.getAttribute('aria-pressed'),'false');
    assert.equal(await mute.getAttribute('aria-label'),'静音');
    assert(await listen.evaluate(b => document.activeElement === b));
    assert(await page.locator('body.running').count());
    assert.deepEqual(await counts(),[ready[0]+1,ready[1]], 'no restart or new selection');
    assert(!await back.isVisible());
    await listen.click();
    assert(!await page.locator('body.running').count());
    await click('[data-act=resultMore]');
    await vol.fill('0.37');
    await vol.press('Home');
    assert.equal(await mute.getAttribute('aria-pressed'),'true');
    await click('[data-act=resultMore]');
    await page.setViewportSize({width:320,height:568});
    assert.match(await back.innerText(),/37%/);
    assert(await back.evaluate(b => {
      const r = b.getBoundingClientRect();
      return r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
        b.scrollWidth <= b.clientWidth + 1;
    }));
    // The sweep has a two-line heading and a separate cue. Secondary
    // links may scroll, but all playback and recording buttons must fit.
    assert(await el('.result-actions').evaluate(n => n.getBoundingClientRect().bottom <= innerHeight),
      'keep every primary action on screen with longer advice');
    const paused = await counts();
    await back.tap();
    assert.deepEqual(await counts(),paused);
    assert.equal(await vol.inputValue(),'0.37');
    assert(!await page.locator('body.running').count());
    await click('header [data-act=settings]');
    assert.equal(await el('#prefVol').inputValue(),'0.37');
    await el('#prefVol').press('Home');
    await page.keyboard.press('Escape');
    assert(await back.isVisible());
    await click('header [data-act=cover]');
    await take(4,false,true);
    assert(await back.isVisible());
    assert(await el('.result-more').evaluate(n => n.getBoundingClientRect().bottom <= innerHeight),
      'the short advice fixture fits all secondary links too');
    await click('header [data-act=cover]');
    await take(10);
    await click('.result-nav [data-act=next]');
    await el('.result-evidence button').waitFor();
    assert.match(await back.innerText(),/37%/);
    await back.press('Space');
    assert.equal(await vol.inputValue(),'0.37');
    assert(!await page.locator('body.running').count());
    await click('header [data-act=cover]');
    await take(4,true);
    assert.match(await el('.result-top').innerText(), /人声|连续/);
    assert(!await back.isVisible(), 'a silent recording must not imply the player is muted');
    assert.deepEqual(errors, []);
    console.log('PASS silent playback indicator, retained gain, no restart, pause, touch, settings, navigation and silent input');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
