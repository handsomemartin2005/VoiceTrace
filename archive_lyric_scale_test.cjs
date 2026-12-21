// Optional offline browser regression. Run with Playwright and Edge: node archive_lyric_scale_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

function fixture() {
  const samples = 20 * 16000, wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * 440 * i / 16000)), 44 + i * 2);
  return { name: '合成练声片段'.repeat(6) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function exercise(p) {
  const controls = '.lyTop [data-act=home], .practice [data-act=only], footer [data-act=next]';
  const sizes = [[320, 568], [390, 844], [844, 390], [568, 320], [683, 384], [1366, 768]];
  async function check() {
    await p.evaluate(() => document.fonts.ready);
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      const values = [];
      for (const size of ['normal', 'large']) {
        await p.evaluate(size => document.body.dataset.lyricSize = size, size);
        await p.locator('.lyrics').evaluate(async box => {
          await Promise.all(box.getAnimations({subtree: true}).map(a => a.finished));
        });
        const metrics = await p.evaluate(controls => {
          const box = document.querySelector('.lyrics').getBoundingClientRect();
          const rows = [...document.querySelectorAll('.lyrics [data-line]')].filter(e => e.offsetWidth);
          const fits = rows.every(row => {
            const r = row.getBoundingClientRect();
            return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 &&
              row.scrollWidth <= row.clientWidth + 1 && row.scrollHeight <= row.clientHeight + 1;
          });
          const actions = [...document.querySelectorAll(controls)];
          const visible = actions.length === 3 && actions.every(action => {
            const r = action.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1 &&
              action.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          });
          const font = e => e ? parseFloat(getComputedStyle(e).fontSize) : 0;
          return { fits, visible, main: font(document.querySelector('.lyrics .lead')),
            other: font(rows.find(e => !e.matches('.lead'))) };
        }, controls);
        assert(metrics.fits && metrics.visible && metrics.main > metrics.other && metrics.other >= 16,
          [width, height, size, JSON.stringify(metrics)].join(' '));
        values.push(metrics);
      }
      assert(values[1].main > values[0].main && values[1].other > values[0].other, 'both rows should scale at ' + width);
    }
  }
  await check();
  await p.locator('[data-act=settings]').click();
  const sample = p.locator('.lyricSample strong');
  const size = () => sample.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  const large = await size();
  await p.selectOption('#prefSize', 'normal');
  assert(large > await size());
  await p.keyboard.press('Escape');
  const wav = fixture();
  await p.locator('header [data-act=import]').click();
  await p.setInputFiles('#choose', wav);
  await p.getByRole('heading', {name: wav.name}).waitFor();
  await p.locator('.tabs [data-act=sing]').click();
  await p.locator('#progress').fill('7');
  await check();
  assert.equal(await p.locator('.lyrics .lead').textContent(), '00:05 – 00:10');
  await p.setViewportSize({ width: 320, height: 568 });
  await p.locator('footer [data-act=next]').click();
  await p.locator('.practice [data-act=only]').click();
  await p.waitForSelector('body.running');
  await p.locator('.lyTop [data-act=home]').click();
  assert.equal(await p.locator('.lyrics').count(), 0);
  console.log('PASS demo and local time ranges at six viewport sizes, settings preview and controls.');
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
