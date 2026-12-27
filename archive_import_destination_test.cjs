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
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function () {
        if (this.name === '延迟.wav') return new Promise(resolve => {
          window.releaseFile = () => resolve(read.call(this));
        });
        return read.call(this);
      };
      const send = Worker.prototype.postMessage;
      window.uploads = [];
      Worker.prototype.postMessage = function (m, ...args) {
        if (m.x && !m.recheck && !m.enhance) uploads.push(m.mode);
        return send.call(this, m, ...args);
      };
    });
    const target = el('#importTarget');
    const picked = () => el('#importTarget input:checked').getAttribute('value');
    const set = key => click('#importTarget label:has([value='+key+'])');
    const load = input => page.setInputFiles('#choose',input);
    const song = {...fixture(),name:'两条路径.wav'};
    const close = () => page.keyboard.press('Escape');
    const on = screen => el('body[data-screen='+screen+']').waitFor();
    await page.goto(url);
    await click('#startImport');
    assert(await target.isVisible(), 'show where a file will open');
    assert.equal(await picked(),'feedback');
    await el('#kind').selectOption('mix');
    await el('#importTarget input:checked').press('ArrowRight');
    assert.equal(await picked(),'home');
    assert.equal(await el('#kind').inputValue(),'mix');
    assert.equal(await target.evaluate(n => n.getAnimations({subtree:true}).length),0);
    await close();
    await click('#startImport');
    assert.equal(await picked(),'feedback', 'cancel does not change the entry point');
    await set('home');
    await load({...song,name:'延迟.wav'});
    await page.waitForFunction(() => !!window.releaseFile);
    assert(await el('#importTarget input').isDisabled());
    await close();
    await click('header [data-act=import]');
    assert.equal(await picked(),'home');
    await set('feedback');
    await page.evaluate(() => releaseFile());
    await load({...song,buffer:Buffer.alloc(20)});
    await page.waitForFunction(() => !document.querySelector('#importTarget').disabled &&
      /无法|请|失败/.test(document.querySelector('#upload').textContent));
    assert.equal(await picked(),'feedback');
    assert.deepEqual(await page.evaluate(() => uploads),[]);
    await load(song);
    await on('feedback');
    await el('.result-evidence button').waitFor();
    assert.match(await el('.result-source').innerText(), /两条路径/);
    assert.deepEqual(await page.evaluate(() => uploads),['dry']);
    await click('header [data-act=cover]');
    await on('home');
    await page.setViewportSize({width:320,height:568});
    await click('#startImport');
    assert.equal(await picked(),'feedback');
    const fits = () => target.evaluate(n => {
      const r = n.closest('dialog');
      const buttons = [...r.querySelectorAll('button,select')].filter(el => el.clientHeight);
      return r.scrollWidth <= r.clientWidth + 1 && r.scrollHeight <= r.clientHeight + 1 &&
        buttons.every(el => el.getBoundingClientRect().height >= 44) &&
        [...n.querySelectorAll('label')].every(label => {
        const box = label.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && box.height >= 44 &&
          label.scrollWidth <= label.clientWidth + 1;
      });
    });
    assert(await fits(), 'touch sizes and no horizontal scrolling');
    await set('home');
    await el('#kind').selectOption('mix');
    assert(await fits(), 'longer advice must still fit');
    await load({...song,name:'档案合成.wav'});
    await el('#popup').waitFor({state:'hidden'});
    await on('home');
    await page.waitForFunction(() => document.querySelector('#content h1')?.innerText.includes('档案合成'));
    assert.deepEqual(await page.evaluate(() => uploads),['dry','mix']);
    assert.equal(await el('.local-result').count(),0);
    await page.goto(url+'#cover');
    await el('#cover[open]').waitFor();
    await click('#cover #startImport');
    assert.equal(await picked(),'feedback');
    await set('home');
    await load({...song,name:'从首页选档案.wav'});
    await el('#cover').waitFor({state:'hidden'});
    await on('home');
    await page.waitForFunction(() => document.querySelector('#content h1')?.innerText.includes('从首页选档案'));
    console.log('PASS both import destinations, keyboard, narrow screen, cancellation, stale decode, retry and cover');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
