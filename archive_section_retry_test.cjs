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
      const post = Worker.prototype.postMessage;
      window.requests = [];
      window.failure = 'source';
      Worker.prototype.postMessage = function (m,...args) {
        if (!m.recheck || !/^take-[3-9]/.test(m.ctx?.source)) return post.call(this,m,...args);
        requests.push([m.ctx.source,m.first,m.x.length,m.mode]);
        const receive = this.onmessage;
        this.onmessage = e => {
          if (!failure || !e.data.out) return receive(e);
          const out = { ...e.data.out };
          if (failure === 'frames') out.frames = out.frames.slice(0, 1);
          else out[failure] = failure === 'mode' ? 'dry' : 'take-0';
          receive({data:{out}});
        };
        return post.call(this,m,...args);
      };
    });
    await page.goto(url+'#cover');
    await click('#startImport');
    await page.setInputFiles('#choose',fixture(4));
    const retry = '.local-result [data-act=reanalyze]';
    await el(retry).waitFor();
    assert.match(await el('.result-top h1').innerText(),/没能分析/);
    const original=await el('.result-source').innerText();
    await click('[data-act=resultListen]');
    await el('body.running').waitFor();
    await page.evaluate(() => window.failure='frames');
    await click(retry);
    await el(retry).waitFor();
    assert.match(await el('.result-top h1').innerText(),/没能分析/);
    assert.equal(await el('.result-source').innerText(),original);
    await page.evaluate(() => window.failure=null);
    await click(retry);
    await el('.result-actions [data-act=resultLoop]').waitFor();
    assert(!await el('body.running').count());
    assert.equal(await el('.result-source').innerText(),original);
    assert.deepEqual(await page.evaluate(() => requests),Array(3).fill(['take-3',0,64000,'dry']));
    await page.setViewportSize({width:320,height:640});
    await click('header [data-act=cover]');
    await click('#startImport');
    await el('#kind').selectOption('mix');
    await page.evaluate(() => window.failure='mode');
    await page.setInputFiles('#choose',fixture(8));
    await el(retry).waitFor();
    assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1));
    await click('.result-more [data-act=studio]');
    await el('.digest [data-act=reanalyze]').waitFor();
    await page.evaluate(() => window.failure=null);
    await click('.digest [data-act=reanalyze]');
    await el('.digest [data-act=detail]').waitFor();
    assert.doesNotMatch(await el('.digest').innerText(), /没能分析/);
    assert.deepEqual(await page.evaluate(() => requests.slice(-2)),[['take-4',0,80000,'mix'],['take-4',0,80000,'mix']]);
    console.log('PASS wrong source, frames and mode, retry with the same samples, recovery on the feedback page and studio');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
