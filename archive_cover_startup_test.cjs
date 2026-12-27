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
      window.demoLoads = 0;
      window.sleeves = 0;
      const encode = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = function(...args) {
        if (this.width === 840 && this.height === 840) sleeves++;
        return encode.apply(this,args);
      };
      window.checks = [];
      window.Float32Array = new Proxy(Float32Array, {
        construct(fn,args,newTarget) {
          if (args[0] === 40*16000) window.demoLoads++;
          return Reflect.construct(fn,args,newTarget);
        }
      });
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(m,...args) {
        if(m.recheck) checks.push(m.ctx.source);
        return post.call(this,m,...args);
      };
    });
    const boot = async (hash = '#cover') => {
      await page.goto('about:blank');
      await page.goto(url + hash);
      await el('#cover[open]').waitFor();
    };
    const reopenCover = async () => {
      // The masthead now returns to the disc. Visit the separate practice landing explicitly.
      await page.evaluate(() => { location.hash = 'cover'; });
      await el('#cover[open]').waitFor();
    };
    const work = () => page.evaluate(() => [demoLoads, ...checks]);
    const sample = () => el('.sampleGraph svg path[vector-effect]').getAttribute('d');
    await page.goto(url);
    await el('.identity h1').waitFor();
    assert.deepEqual(await work(),[1,'take-0'],'the disc landing needs the current demo');
    assert.equal(await page.evaluate(() => sleeves),1);
    await boot();
    assert.equal(await page.evaluate(() => sleeves),1);
    assert.deepEqual(await work(),[0],'landing must not synthesize or analyse the entire demo');
    const preview = await sample();
    assert(preview.length>1500);
    await click('#startImport');
    await page.keyboard.press('Escape');
    assert.deepEqual(await work(),[0]);
    await click('#startImport');
    await page.setInputFiles('#choose',fixture());
    await el('.result-evidence button').waitFor();
    assert.deepEqual(await work(),[0,'take-3']);
    await reopenCover();
    assert.equal(await sample(),preview);
    await click('#enterArchive');
    await el('.identity h1').waitFor();
    assert.equal(await el('.identity h1').innerText(),'合成练习.wav');
    assert.deepEqual(await work(),[0,'take-3']);
    await boot();
    await page.setViewportSize({width:390,height:844});
    await click('#startDemo');
    await el('#pitchLesson').waitFor();
    assert.deepEqual(await work(),[1],'lesson needs sound, but no hidden feedback');
    await page.keyboard.press('Escape');
    await el('#pitchLesson').waitFor({state:'hidden'});
    await page.keyboard.press('Escape');
    await el('.identity h1').waitFor();
    assert.deepEqual(await work(),[1,'take-0']);
    await reopenCover();
    assert.equal(await sample(), preview,'preview should be identical after the audio is ready');
    await page.goBack();
    await el('.identity h1').waitFor();
    await page.goForward();
    await el('#cover[open]').waitFor();
    assert.deepEqual(await work(),[1,'take-0']);
    await boot();
    await click('#startLibrary');
    await el('#trackQuery').waitFor();
    await page.goto('about:blank');
    await page.goto(url + '#studio');
    await el('.chart').waitFor();
    assert.deepEqual(await work(),[1,'take-0']);
    console.log('PASS default disc, cold cover, import, lesson, archive, navigation, library, deep link and matching preview');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
