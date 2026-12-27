// Offline Edge regression using an in-memory F♯4, G4, G♯4 signal.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { note } = require('./probes.cjs');

function tones() {
  const wav = Buffer.alloc(44 + 12 * 32000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (const key of [66, 67, 68]) {
    const x = note('steady', 440 * 2 ** ((key - 69) / 12));
    x.forEach((sample, i) => wav.writeInt16LE(Math.round(sample * 32000), 44 + ((key - 66) * 64000 + i) * 2));
  }
  return { name: '起始音验证.wav', mimeType: 'audio/wav', buffer: wav };
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({
      offline: true, reducedMotion: 'reduce', viewport: { width: 1366, height: 768 },
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      window.jobs = [];
      window.Worker = class extends Worker {
        postMessage(data, transfer) {
          if (data.recheck) {
            jobs.push([data.x.length, data.entryNote]);
            if (window.hold && data.x.length === 192000) {
              const reply = this.onmessage;
              window.release = () => reply({ data: { out: { highs: [] } } });
              return;
            }
          }
          return super.postMessage(data, transfer);
        }
      };
    });
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#studio');
    await page.getByRole('button', { name: '专业', exact: true }).click();
    const el = selector => page.locator(selector);
    const map = el('[data-act=mixMap]'), entry = el('#mixEntry');
    const choose = n => entry.selectOption(String(n));
    const markerPixels = () => el('.over canvas').evaluate(c => {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 108 && data[i + 1] === 219 && data[i + 2] === 191) return true;
      return false;
    });
    const fits = async () => {
      for (const width of [320, 390, 481, 668, 768, 1024, 1366]) {
        await page.setViewportSize({ width, height: 800 });
        for (const control of [entry, map]) {
          const box = await control.boundingBox();
          assert(box && box.x >= 0 && box.x + box.width <= width, 'visible at ' + width);
          assert(await control.evaluate(n => n.scrollWidth <= n.clientWidth + 1), 'readable at ' + width);
        }
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'overflow at ' + width);
      }
    };
    await entry.waitFor();
    assert.equal(await entry.inputValue(), '67');
    assert.deepEqual(await entry.locator('option').allTextContents(),
      ['C4', 'D4', 'E4', 'F4', 'F♯4', 'G4 · 默认', 'G♯4', 'A4', 'A♯4', 'B4', 'C5']);
    await fits();
    // Seed playback history so Previous can switch away during a pending scan.
    await el('[data-act=studioOnce]').click();
    await el('[data-act=studioOnce]').click();
    await el('header [data-act=import]').click();
    await page.selectOption('#kind', 'dry');
    await page.setInputFiles('#choose', tones());
    await el('#popup').waitFor({ state: 'hidden' });
    await el('header [data-act=studio]:visible, .result-more [data-act=studio]:visible').last().click();
    await entry.waitFor();
    await fits();

    const scan = async expected => {
      await map.click();
      await el('.mixMap').waitFor();
      const rows = el('[data-mix-row] b');
      assert.deepEqual((await rows.allTextContents()).map(text => text.slice(0, 5)), expected);
      await page.keyboard.press('Escape');
      assert.equal(await markerPixels(), !!expected.length);
    };
    await scan(['00:04', '00:08']);
    await choose(68);
    assert.equal(await map.innerText(), '标记混声');
    assert(!await markerPixels());
    await scan(['00:08']);
    await choose(66);
    await scan(['00:00', '00:04', '00:08']);
    await choose(69);
    await scan([]);
    assert.deepEqual(await page.evaluate(() => jobs.filter(([n]) => n === 192000).map(([, k]) => k)), [67, 68, 66, 69]);
    await el('footer [data-act=next]').click();
    assert.deepEqual(await page.evaluate(() => jobs.at(-1)), [80000, 67], 'manual selection remains independent');
    await choose(67);
    await page.evaluate(() => { window.hold = true; });
    await map.click();
    await choose(68);
    await choose(67);
    await page.evaluate(() => { window.hold = false; window.release(); });
    assert(!await el('#popup').isVisible());
    await scan(['00:04', '00:08']);
    await choose(66);
    await page.evaluate(() => { window.hold = true; });
    await map.click();
    await el('footer [data-act=previousTrack]').click();
    await page.evaluate(() => window.release());
    assert(!await el('#popup').isVisible());
    assert.equal(await map.innerText(), '标记混声');
    assert.deepEqual(errors, []);
    console.log('PASS mix entry, pitch limits, full rescan, stale results, markers and narrow layouts');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
