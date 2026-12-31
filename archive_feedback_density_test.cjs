// Offline regression using Playwright and a Chromium browser.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'], chromiumSandbox: process.platform === 'win32',
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push('unexpected network request'); return r.abort(); });
    const go = hash => page.goto(pathToFileURL(__dirname + '/index.html').href + hash);
    const el = s => page.locator(s);
    const hit = s => el(s).click();
    // Visualisation fixture, not an acoustic accuracy test. The two worker
    // boundaries receive deterministic frames; the controls and player are real.
    await page.addInitScript(() => {
      window.lookups = 0;
      window.sounds = [];
      const startNode = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        sounds.push(args.slice(1));
        return startNode.apply(this, args);
      };
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (input, ...args) {
        if (input.x?.length !== 359 * 16000) return send.call(this, input, ...args);
        const frames = Array.from({length:35900}, (_, i) => ({
          t:i/100, db:-22, conf:.94,
          f:220*2**((2*Math.sin(i/119) + .16*Math.sin(i/3))/12),
        }));
        for (let i=12500; i<12900; i++) frames[i].f = 0;
        for (let i=24500; i<24560; i++) frames[i].f = 880;
        let out = {frames};
        if (input.recheck) {
          lookups++;
          const range = {start:0, end:359};
          out = {...out, ...range, mode:input.mode, source:input.ctx.source, sampleRate:16000,
            events:[], highs:[], limitations:[], guidance:{issues:[]},
            metrics:{voicedPct:99, sampleCount:input.x.length, frameCount:frames.length, clipped:false},
            eligibility:{target:range, referenceRanges:[range]}};
        }
        setTimeout(() => this.dispatchEvent(new MessageEvent('message', {data:{out}})));
      };
    });
    await go('#archive');
    await hit('header [data-act=import]');
    const bytes = 359 * 16000 * 2, wave = Buffer.alloc(44 + bytes);
    wave.write('RIFF'); wave.writeUInt32LE(bytes + 36, 4);
    wave.write('WAVEfmt ', 8); wave.writeUInt32LE(16, 16);
    wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
    wave.writeUInt32LE(16000, 24); wave.writeUInt32LE(32000, 28);
    wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34);
    wave.write('data', 36); wave.writeUInt32LE(bytes, 40);
    await page.setInputFiles('#choose', {name:'long.wav', mimeType:'audio/wav', buffer:wave});
    await el('.identity h1').filter({hasText:'long.wav'}).waitFor();
    await hit('header [data-act=studio]');
    await el('.chart').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const pro = el('[data-layout=pro]');
    if (await pro.isVisible()) await pro.click();
    await hit('[data-act=fit]');
    await el('output').filter({hasText:'全曲'}).waitFor();
    await el('[data-boundary=end]').press('End');
    await page.waitForFunction(() => lookups > 0);
    await hit('.albumtop [data-act=feedback]');
    const path = el('.result-plot path');
    await path.waitFor();
    const geometry = await path.getAttribute('d');
    const commands = geometry.match(/[ML]/g).length;
    console.log('359 s SVG', commands, 'commands', geometry.length, 'bytes');
    assert.equal(geometry.match(/M/g).length, 4, 'gap, jump and return must remain disconnected');
    const slider = el('.trace-seek');
    const count = await page.evaluate(() => lookups);
    for (const width of [1366, 320]) {
      await page.setViewportSize({width, height:width === 320 ? 640 : 768});
      await slider.focus();
      await slider.press('End');
      await slider.press('ArrowLeft');
      assert.equal(await slider.getAttribute('aria-valuenow'), '358.89');
      await slider.press('Enter');
      const [offset, duration] = await page.evaluate(() => sounds.at(-1));
      assert.equal(offset, 358.89);
      assert(Math.abs(duration - .11) < 1e-7);
    }
    assert.equal(await page.evaluate(() => lookups), count, 'seeking must not repeat the analysis');
    assert.deepEqual(errors, []);
    assert(commands <= 4*1000 + 16, 'display budget for a 1000-unit SVG at 1x');
    console.log('PASS long feedback SVG, gaps, jumps, keyboard precision and exact playback');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
