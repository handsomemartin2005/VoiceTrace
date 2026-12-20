// Optional offline browser regression. Run with Playwright and Edge: node archive_tail_time_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

function fixture(duration) {
  const samples = Math.round(duration * 16000), wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * 440 * i / 16000)), 44 + i * 2);
  return { name: '合成练声片段'.repeat(6) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function prepare(p, duration) {
  const wav = fixture(duration);
  await p.locator('header [data-act=import]').click();
  await p.setInputFiles('#choose', wav);
  await p.getByRole('heading', {name: wav.name}).waitFor();
  await p.locator('.tabs [data-act=sing]').click();
  await p.locator('footer [data-act=next]').click();
  await p.setViewportSize({width: 390, height: 844});
}

async function exercise(p) {
  await prepare(p, 5.6);
  const lead = p.locator('.lyrics .lead');
  const tail = '00:05.00 – 00:05.60';
  assert.equal(await lead.textContent(), tail);
  assert.equal(await p.locator('.lyrics [data-line="0"]').textContent(), '00:00 – 00:05');
  for (const [width, height] of [[320, 568], [390, 844], [490, 390], [568, 320], [1366, 768]]) {
    await p.setViewportSize({width, height});
    for (const size of ['normal', 'large']) {
      await p.evaluate(size => document.body.dataset.lyricSize = size, size);
      const fits = await lead.evaluate(async e => {
        await Promise.all(e.getAnimations().map(a => a.finished));
        return [document.documentElement, e.parentElement, e].every(n => n.scrollWidth <= n.clientWidth + 1) &&
          e.scrollHeight <= e.clientHeight + 1;
      });
      assert(fits, 'time range clipped at ' + width + ' ' + size);
    }
  }
  await p.setViewportSize({width: 320, height: 568});
  await p.locator('.practice [data-act=phrases]').click();
  assert.equal(await p.locator('#popup [data-line]').count(), 2);
  assert((await p.locator('#popup').textContent()).includes(tail));
  assert(await p.locator('#popup').evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  await p.keyboard.press('Escape');
  await p.evaluate(() => {
    const proto = AudioBufferSourceNode.prototype, start = proto.start;
    proto.start = function (when, offset, duration) {
      window.played = {offset, duration, total: this.buffer.duration};
      return start.apply(this, arguments);
    };
  });
  await p.locator('.practice [data-act=only]').click();
  const {offset, duration, total} = await p.evaluate(() => window.played);
  assert.equal(offset, 5);
  assert(Math.abs(duration - .6) < 1e-6 && offset + duration <= total + 1e-6);
  await p.reload();
  await prepare(p, 8);
  assert.equal(await lead.textContent(), '00:05 – 00:08');
  await p.reload();
  await prepare(p, 5.003);
  assert.match(await p.locator('.lyrics [data-line="1"]').textContent(), /不足 0.01 秒/);
  console.log('PASS 5.60 s tail, phrase list, exact buffer boundary, narrow layout and whole seconds.');
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    await page.goto(url);
    await page.waitForSelector('.lyrics .lead');
    await exercise(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1 });
