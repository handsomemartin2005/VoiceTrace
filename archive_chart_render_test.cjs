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
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push('unexpected network request'); return r.abort(); });
    const go = hash => page.goto(pathToFileURL(__dirname + '/index.html').href + hash);
    const el = s => page.locator(s);
    const hit = s => el(s).click();
    // Supply deterministic frames at the worker boundary. The timed part
    // includes only the synchronous chart redraw, not decoding / analysis.
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage;
      window.jobs = 0;
      Worker.prototype.postMessage = function (input, ...args) {
        if (!input.recheck && input.x?.length > 300 * 16000) {
          const frames = Array.from({ length: input.x.length / 160 }, (_, i) => ({
            t: i / 100, db: -22 + 4 * Math.sin(i / 85),
            f: 200 * 2 ** ((4 * Math.sin(i / 260) + .24 * Math.sin(i / 3)) / 12), conf: .92,
          }));
          setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: { out: { frames } } })));
          return;
        }
        if (input.recheck) jobs++;
        return post.call(this, input, ...args);
      };
      const proto = CanvasRenderingContext2D.prototype, stroke = proto.stroke;
      proto.stroke = function (...args) {
        if (this.canvas.closest('.chart, .over')) window.draws++;
        return stroke.apply(this, args);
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
    const before = await page.evaluate(() => jobs);
    for (const mode of ['pitch','volume']) {
      await hit('[data-view=' + mode + ']');
      const draw = await page.evaluate(() => {
        const button = document.querySelector('[data-act=fit]'), timings = [];
        for (let i = 0; i < 7; i++) {
          window.draws = 0;
          const start = performance.now();
          button.click();
          timings.push(performance.now() - start);
        }
        return {strokes:draws, medianMs:timings.sort((a,b) => a-b)[3]};
      });
      console.log(mode, draw);
      // Use a deterministic operation budget, not machine-dependent times.
      assert(draw.strokes > 0 && draw.strokes < 1000);
      if (mode === 'volume') {
        // The envelope must still be legible at full-song zoom. Read a
        // median across the chart to ignore grid lines and overlays.
        const contrast = await el('.chart canvas').first().evaluate(canvas => {
          const ctx = canvas.getContext('2d');
          function warmth(fraction) {
            const y = Math.floor(canvas.height * fraction);
            const pixels = ctx.getImageData(0, y, canvas.width, 1).data;
            const samples = [];
            for (let x = Math.floor(canvas.width / 3); x < canvas.width - 10; x += 5)
              samples.push((pixels[x * 4] - pixels[x * 4 + 2]) * pixels[x * 4 + 3] / 255);
            return samples.sort((a,b) => a-b)[Math.floor(samples.length / 2)];
          }
          return warmth(.8) - warmth(.36);
        });
        assert(contrast > 25, 'faint volume envelope: ' + contrast);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await hit('[data-view=pitch]');
    await hit('[data-act=more]');
    assert.notEqual(await el('output').innerText(), '全曲');
    assert.equal(await page.evaluate(() => jobs), before);
    assert.deepEqual(errors, []);
    console.log('PASS long chart, volume, resize, zoom and independent selection analysis');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
