// Optional offline browser regression. Run with Playwright and Edge: node archive_phrase_audition_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

function fixture() {
  const samples = 60 * 16000, wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * 440 * i / 16000)), 44 + i * 2);
  return { name: '合成练声片段'.repeat(6) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function openAt48(p) {
  const wav = fixture();
  await p.locator('header [data-act=import]').click();
  await p.setInputFiles('#choose', wav);
  await p.getByRole('heading', {name: wav.name}).waitFor();
  await p.locator('.tabs [data-act=sing]').click();
  await p.locator('#progress').fill('48');
  await p.locator('.practice [data-act=phrases]').click();
}

async function exercise(p) {
  await p.evaluate(() => {
    const proto = AudioBufferSourceNode.prototype;
    const play = proto.start, stop = proto.stop;
    const active = new Set(), offsets = [];
    window.audioLog = { active, offsets, peak: 0 };
    proto.start = function (...args) {
      active.add(this);
      offsets.push([this.buffer.duration, args[1] || 0]);
      window.audioLog.peak = Math.max(window.audioLog.peak, active.size);
      this.addEventListener('ended', () => active.delete(this), {once: true});
      return play.apply(this, args);
    };
    proto.stop = function (...args) { active.delete(this); return stop.apply(this, args); };
  });
  const active = () => p.evaluate(() => window.audioLog.active.size);
  const pos = () => p.locator('#progress').evaluate(e => e.valueAsNumber);
  const press = key => p.locator('[data-act="' + key + '"]:visible').first().click();
  const audition = i => p.locator('#popup [data-audition="' + i + '"]').click();
  await openAt48(p);
  // Decoding may also create a source in the offline resampling context.
  await p.evaluate(() => { audioLog.offsets.length = 0; audioLog.peak = audioLog.active.size; });
  const current = p.locator('#popup [aria-current=true]');
  assert.equal(await current.count(), 1, 'exactly one row should mark the playhead');
  assert.match(await current.textContent(), /00:45 – 00:50/);
  assert(await current.evaluate(row => {
    const r = row.getBoundingClientRect();
    return row.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), 'current row is in view before interaction');
  await audition(9);
  await audition(10);
  assert.equal(await active(), 1);
  assert.equal(await pos(), 48);
  await press('close');
  assert.equal(await active(), 0);
  await press('only');
  assert(await pos() < 5, 'original 0–5 s selection was preserved');
  await press('phrases');
  assert.equal(await active(), 0, 'main player paused');
  await audition(1);
  await p.keyboard.press('Escape');
  assert.equal(await active(), 0);
  await p.setViewportSize({width: 320, height: 568});
  await press('phrases');
  await audition(2);
  await p.locator('#popup [data-line="3"]').click();
  assert.equal(await active(), 0);
  assert.equal(await pos(), 15);
  await press('only');
  const log = await p.evaluate(() => ({peak: audioLog.peak, offsets: audioLog.offsets}));
  assert.equal(log.peak, 1);
  assert.deepEqual(log.offsets.slice(0, 2), [[5, 0], [5, 0]]);
  assert.deepEqual(log.offsets.at(-1), [60, 15]);
  await p.setViewportSize({width: 1366, height: 768});
  await press('phrases');
  await audition(1);
  await p.locator('.practice [data-act=phrases]').evaluate(el => el.click());
  assert.equal(await active(), 0, 'reopening interrupts the old list');
  await audition(2);
  await p.locator('footer [data-act=queue]').evaluate(el => el.click());
  assert.equal(await active(), 0);
  await p.locator('#popup [data-queue="0"]').click();
  assert.equal(await active(), 1);
  console.log('PASS 48 s current row, two auditions, close/Esc, 320 px locate, selection and audio ownership.');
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
