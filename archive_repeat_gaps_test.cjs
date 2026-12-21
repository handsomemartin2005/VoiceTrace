// Optional offline browser regression. Run with Playwright and Edge: node archive_repeat_gaps_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

function fixture() {
  const samples = 5.6 * 16000, wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * 440 * i / 16000)), 44 + i * 2);
  return { name: '合成练声片段'.repeat(6) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function prepare(p) {
  const wav = fixture();
  await p.locator('header [data-act=import]').click();
  await p.setInputFiles('#choose', wav);
  await p.getByRole('heading', {name: wav.name}).waitFor();
  await p.locator('.tabs [data-act=sing]').click();
  await p.locator('footer [data-act=next]').click();
  await p.setViewportSize({width: 390, height: 844});
}

async function exercise(p) {
  await prepare(p);
  const rounds = p.locator('[data-act=rounds]');
  const press = key => p.locator('[data-act="' + key + '"]:visible').first().click();
  const gap = () => p.waitForFunction(() => document.querySelector('[data-act=rounds]').textContent.includes('留白'));
  const running = () => p.locator('body.running').count();
  const begin = async () => {
    await rounds.click();
    await p.selectOption('#roundCount', '3');
    await p.selectOption('#roundGap', '2');
    await press('beginRounds');
  };
  assert(await rounds.isVisible(), 'finite practice controls are missing');
  assert.equal(await p.locator('[data-act=loop]').getAttribute('aria-pressed'), 'true');
  await p.evaluate(() => {
    const proto = AudioBufferSourceNode.prototype;
    const play = proto.start;
    window.sources = [];
    proto.start = function (when, offset, duration) {
      const row = { when, offset, duration, scheduledAt: this.context.currentTime };
      sources.push(row);
      this.addEventListener('ended', () => row.endedAt = this.context.currentTime, {once: true});
      return play.apply(this, arguments);
    };
  });
  await begin();
  await gap();
  await p.selectOption('#rate', '1.25');
  assert.equal(await p.locator('#progress').inputValue(), '5');
  await p.waitForFunction(() => !document.body.classList.contains('running'));
  const rows = await p.evaluate(() => sources);
  assert.equal(rows.length, 3);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    assert.equal(row.offset, 5);
    assert(Math.abs(row.duration - .6) < .001);
    assert(Math.abs(row.when - row.scheduledAt - (i ? 2 : 0)) < .05);
    assert(Math.abs(row.endedAt - row.when - (i ? .48 : .6)) < .2, 'rate applied to audio only');
  }
  assert.equal(await p.locator('#progress').inputValue(), '5');
  assert.equal(await p.locator('[data-act=loop]').getAttribute('aria-pressed'), 'true');
  for (const cancel of ['play', 'rounds', 'prev', 'home']) {
    await begin();
    await gap();
    await press(cancel);
    assert.equal(await running(), 0, cancel);
    if (cancel === 'prev') await press('next');
  }
  await p.waitForTimeout(2300);
  assert.equal(await running(), 0);
  assert.equal(await p.evaluate(() => sources.length), 11);
  await p.locator('.tabs [data-act=sing]').click();
  await begin();
  await gap();
  await p.setViewportSize({width: 1366, height: 768});
  await press('queue');
  await p.locator('#popup [data-queue="0"]').click();
  await p.waitForTimeout(2200);
  assert.equal(await rounds.textContent(), '跟练');
  assert.equal(await p.evaluate(() => sources.length), 14);
  console.log('PASS three rounds, two 2 s gaps, 1.25x boundary, pause/stop/selection/exit/track cancellation.');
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
