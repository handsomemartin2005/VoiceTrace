// Offline browser regression, no microphone or external requests.
// Run node archive_practice_result_test.cjs with Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function fixture(seconds) {
  const frames = Math.round(seconds * 16000), wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  // Silence, then a continuous frequency sweep and a short final fragment.
  for (let i = 5 * 16000; i < frames; i++) {
    const t = i / 16000 - 5;
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * (220 + 12 * t) * t)), 44 + i * 2);
  }
  return { name: '合成输入'.repeat(12) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function exercise(p) {
  const result = p.locator('.feedback-page');
  const press = key => result.locator('[data-act=' + key + ']').first().click();
  async function openArchiveImport() {
    const fromPractice = await result.isVisible();
    await p.locator('header [data-act=import]').click();
    const target = p.locator('#importTarget');
    assert.equal(await target.locator('input:checked').inputValue(), fromPractice ? 'feedback' : 'home');
    // This scenario deliberately enters practice via the archive and studio.
    await target.locator('input[value=home]').check();
  }
  async function take(duration, kind) {
    await openArchiveImport();
    await p.selectOption('#kind', kind);
    await p.setInputFiles('#choose', fixture(duration));
    await p.locator('#popup').waitFor({ state: 'hidden' });
    await p.locator('header [data-act=studio]').click();
    await p.locator('.albumtop [data-act=feedback]').click();
    await result.locator('[data-act=detail]').waitFor();
  }
  await take(10.4, 'dry');
  assert.match(await result.locator('h1').innerText(), /人声|发声依据不足/);
  assert.equal(await result.getByRole('button', { name: '循环练这句' }).count(), 0);
  await result.getByRole('button', { name: '换下一段' }).click();
  await result.getByRole('img', { name: /音高曲线/ }).waitFor();
  assert.equal(await result.locator('.times').innerText(), '00:05.00 – 00:10.00');
  assert.doesNotMatch(await result.innerText(), /跑调|发声依据不足/);
  assert.match(await result.locator('h1').innerText(), /直接跟练/);
  await result.getByRole('button', {name:'听这一段'}).waitFor();
  await result.locator('h1').click();
  await p.keyboard.press('Space');
  await p.locator('footer [aria-label="暂停播放"]').waitFor();
  await press('resultMore');
  assert(!await p.locator('footer').isVisible());
  assert.equal(await p.locator('body.running').count(), 0);
  await p.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      window.played = [offset, duration, this.playbackRate.value];
      return start.apply(this, arguments);
    };
  });
  await press('resultSpeed');
  assert.equal(await p.locator('#rate').inputValue(), '0.75');
  assert(await result.locator('.result-rate').isVisible());
  await press('resultLoop');
  await p.locator('body.running').waitFor();
  assert(!await p.locator('.toast').isVisible(), 'loop hint must not obscure the pitch trace');
  const [first, length, speed] = await p.evaluate(() => window.played);
  assert.equal(first, 0, 'the stretched buffer contains just the selected five seconds');
  assert.equal(speed, 1);
  assert(Math.abs(length * .75 - 5) <= 1 / 16000);
  assert.equal(await result.locator('.times').innerText(), '00:05.00 – 00:10.00');
  await result.getByRole('button', {name:'暂停循环'}).click();
  assert.equal(await p.locator('body.running').count(), 0);
  assert(!await p.locator('footer').isVisible());
  await press('resultMore');
  assert(await p.locator('footer').isVisible());
  await p.selectOption('#rate', '1');
  assert(!await result.locator('.result-rate').isVisible());
  await press('resultMore');
  await result.locator('h1').click();
  await p.keyboard.press('Space');
  await result.getByRole('button', {name:'暂停循环'}).click();
  assert(!await p.locator('footer').isVisible());
  assert.equal(await p.locator('body.running').count(), 0);
  assert.match(await result.locator('[data-act=resultSpeed]').innerText(), /0.75/);
  await press('detail');
  assert.match(await p.locator('#popup').innerText(), /00:05.00 – 00:10.00/);
  await p.keyboard.press('Escape');
  for (const [width, height] of [[320,568],[390,844],[568,320],[768,1024],[1366,768]]) {
    await p.setViewportSize({width, height});
    assert(await result.evaluate(el => [document.documentElement, el, ...el.querySelectorAll('button')]
      .every(n => n.scrollWidth <= n.clientWidth + 1)), 'overflow at ' + width);
    assert(await p.locator('header').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  await press('next');
  assert.equal(await result.locator('.times').innerText(), '00:10.00 – 00:10.40');
  assert.match(await result.innerText(), /不足一秒/);
  await press('resultListen');
  const [offset, span] = await p.evaluate(() => window.played);
  assert.equal(offset, 9);
  assert(Math.abs(span - 1.4) < 1e-6);
  await press('resultExpand');
  assert.equal(await result.locator('.times').innerText(), '00:05.40 – 00:10.40');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowRight');
  await result.getByText('片段不足一秒').waitFor();
  assert.equal(await result.locator('.times').innerText(), '00:10.00 – 00:10.40');
  await take(.42, 'mix');
  assert.match(await result.innerText(), /伴奏/);
  await result.getByRole('button', {name: '换一段录音'}).click();
  await p.locator('#kind').waitFor();
  await p.keyboard.press('Escape');
  const sample = fixture(10);
  const input = require('./probes.cjs').note('hard', 392);
  sample.buffer.fill(0, 44);
  for (let i = 0; i < input.length; i++) {
    sample.buffer.writeInt16LE(Math.round(30000 * input[i]), 44 + (80000 + i) * 2);
  }
  await openArchiveImport();
  await p.setInputFiles('#choose', sample);
  await p.locator('#popup').waitFor({ state: 'hidden' });
  await p.locator('header [data-act=studio]').click();
  await p.locator('.albumtop [data-act=feedback]').click();
  await press('next');
  await result.getByText(/重点听/).waitFor();
  const evidence = await result.locator('.result-legend strong').innerText();
  assert.match(evidence, /00:0[5-9]\.[0-9]{2} – 00:0[5-9]\.[0-9]{2}/);
  await press('resultListen');
  const [when, duration] = await p.evaluate(() => window.played);
  assert(when >= 5 && duration > 0 && when + duration <= 10);
  await press('prev');
  await result.getByText(/这段听不清/).waitFor();
  assert.equal(await result.locator('.result-legend strong').count(), 0);
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'],
  });
  try {
    const p = await browser.newPage({ viewport: {width:1366, height:768}, reducedMotion: 'reduce' });
    const errors = [];
    p.on('pageerror', err => errors.push(err.message));
    p.setDefaultTimeout(8000);
    await p.route(/^https?:/, route => route.abort());
    await p.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    await exercise(p);
    assert.deepEqual(errors, []);
    console.log('PASS local feedback, real selection, silence, playback, short tail, mix and 5 layouts');
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1 });
