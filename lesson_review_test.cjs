// Optional browser test: node lesson_review_test.cjs (Playwright + Edge).
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = require('node:url').pathToFileURL(require('node:path').resolve(__dirname, 'index.html')).href;

function wav() {
  const n = 32000, data = Buffer.alloc(44 + 2 * n);
  data.write('RIFF'); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(16000, 24); data.writeUInt32LE(32000, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(8000 * Math.sin(i * Math.PI / 20)), 44 + i * 2);
  return { name: '测试&合成'.repeat(13) + '.wav', buffer: data, mimeType: 'audio/wav' };
}

async function run(browser) {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => /^(file|data|blob):/.test(r.request().url()) ? r.continue() : r.abort());
  await p.addInitScript(() => {
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => { throw Error('No microphone') };
    const create = AudioContext.prototype.createBufferSource;
    const active = new Set(), log = window.lessonAudio = { count: 0, starts: [], max: 0 };
    AudioContext.prototype.createBufferSource = function () {
      const n = create.call(this), start = n.start.bind(n), stop = n.stop.bind(n);
      const ended = () => { active.delete(n); log.count = active.size; };
      n.addEventListener('ended', ended);
      n.stop = (...args) => { stop(...args); ended(); };
      n.start = (...args) => {
        start(...args); active.add(n); log.count = active.size; log.max = Math.max(log.max, active.size);
        log.starts.push([n.buffer.length, n.buffer.sampleRate, n.playbackRate.value]);
      };
      return n;
    };
  });
  // The default route now opens the record directly. Also cover the optional introduction.
  await p.goto(url);
  await p.waitForSelector('.specs');
  assert.equal(await p.locator('#cover').count(), 0);
  await p.goto(url + '#cover');
  await p.click('#enterArchive');
  await p.waitForSelector('#cover', { state: 'detached' });
  await p.waitForSelector('.specs');
  const el = s => p.locator(s);
  const press = k => el('[data-act="' + k + '"]:visible').first().click();
  const enter = s => el(s).press('Enter');
  const status = () => p.evaluate(() => window.lessonAudio);
  const before = () => p.evaluate(() =>
    ['h1', '#interval', '#fav', '#rate', '#progress', '[data-act=loop]'].map(s => {
      const n = document.querySelector(s);
      return n.getAttribute('aria-pressed') ?? n.value ?? n.textContent;
    }));
  const fits = () => el('#popup').evaluate(d => d.scrollWidth <= d.clientWidth + 1);
  const open = async () => { await press('marks'); await enter('#lessonOpen'); };
  const close = async () => { await p.keyboard.press('Escape'); await el('#popup').waitFor({ state: 'hidden' }); };
  const text = () => el('#lessonPanel').innerText();
  const answer = async (selector, yes) => {
    p.once('dialog', d => yes ? d.accept() : d.dismiss());
    await el(selector).click();
  };
  await open();
  assert.ok(await el('#lessonSend').isDisabled());
  await close();
  await press('save'); await press('next'); await press('save');
  await p.selectOption('#rate', '1.25');
  const first = await before();
  await open();
  assert.match(await text(), /同一设备.*无登录.*关闭页面/);
  await p.selectOption('#lessonPick', '0');
  await enter('#lessonSend');
  assert.ok(await el('#lessonText').isVisible(), 'A teacher must supply the task');
  const task = '合成要求 <img id="unescaped"> & " \n复听';
  await p.fill('#lessonText', task);
  await enter('#lessonSend');
  assert.equal(await el('#unescaped').count(), 0);
  assert.ok((await text()).includes(task));
  assert.equal(await el('#lessonPick option').count(), 2, 'Example excluded');
  await p.selectOption('#lessonPick', '0');
  await enter('#lessonTry');
  assert.deepEqual((await status()).starts.at(-1), [80000, 16000, 1]);
  await enter('#lessonSend');
  assert.equal((await status()).count, 0);
  await el('#lessonPanel').getByRole('button', { name: '听第 1 遍' }).press('Enter');
  await close();
  assert.equal((await status()).count, 0);
  assert.deepEqual(await before(), first);
  await open();
  await enter('#lessonDone');
  assert.ok(await el('#lessonText').isVisible(), 'Blank feedback cannot complete a take');
  const feedback = '合成反馈 <em id="raw"> & 第一遍';
  await p.fill('#lessonText', feedback);
  await enter('#lessonRetry');
  assert.ok((await text()).includes(feedback)); assert.equal(await el('#raw').count(), 0);
  assert.equal(await el('#lessonPick option').count(), 1, 'No repeat submission');
  await close();
  const missing = el('#lessonPanel button:disabled').filter({ hasText: '收藏已移除' });
  const submitted = el('#lessonPanel').getByRole('button', { name: '听第 1 遍' });
  await press('save');
  await open();
  assert.equal(await missing.count(), 1, 'A deleted submission cannot be replayed');
  assert.equal(await submitted.count(), 0);
  await close();
  // Saving the same selection immediately restores the removed bookmark.
  await press('save');
  await open();
  assert.equal(await missing.count(), 0);
  assert.equal(await el('#lessonPick option').count(), 1, 'Restoring does not allow a duplicate submission');
  assert.ok(await submitted.isEnabled());
  const plays = (await status()).starts.length;
  await submitted.press('Enter');
  assert.equal((await status()).starts.length, plays + 1);
  assert.deepEqual((await status()).starts.at(-1), [80000, 16000, 1]);
  await close();
  assert.equal((await status()).count, 0);
  await press('save'); // Leave the first submission unavailable for the second take.
  await press('import');
  const file = wav(); await p.setInputFiles('#choose', file);
  await p.getByRole('heading', { name: file.name }).waitFor();
  await press('save');
  await press('marks'); await el('[data-del="0"]').click(); await press('close');
  await p.setViewportSize({ width: 320, height: 480 });
  const current = await before();
  await open();
  assert.ok(await fits());
  assert.equal(await missing.count(), 2);
  assert.equal(await el('#lessonPick option').count(), 2);
  await p.selectOption('#lessonPick', '0'); await enter('#lessonSend');
  await el('#lessonPanel').getByRole('button', { name: '听第 2 遍' }).press('Space');
  assert.deepEqual((await status()).starts.at(-1), [32000, 16000, 1]);
  await press('close'); assert.equal((await status()).count, 0);
  assert.deepEqual(await before(), current);
  await open();
  await p.fill('#lessonText', '合成反馈二'); await enter('#lessonDone');
  assert.match(await text(), /已确认完成/); assert.ok((await text()).includes(feedback));
  assert.match(await text(), /合成反馈二/); assert.ok(await fits());
  await answer('#lessonClear', false); assert.match(await text(), /合成反馈二/);
  await answer('#lessonClear', true);
  assert.ok(!(await text()).includes(feedback));
  await p.selectOption('#lessonPick', '0'); await p.fill('#lessonText', '另一份合成要求');
  await enter('#lessonSend'); await answer('#lessonEnd', true);
  assert.match(await text(), /已结束/); assert.equal(await el('#lessonSend').count(), 0);
  await close(); assert.deepEqual(await before(), current);
  assert.equal((await status()).max, 1);
  await p.goto(url);
  await p.reload();
  await p.waitForSelector('.specs');
  assert.equal(await p.locator('#cover').count(), 0);
  await open();
  assert.doesNotMatch(await text(), /另一份合成要求/);
  assert.deepEqual(errors, []);
  console.log('PASS same-page lesson, two takes, repeat guard, missing marks, feedback, narrow keyboard, cleanup.');
}
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, chromiumSandbox: process.platform === 'win32', args: ['--mute-audio'] });
  try { await run(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
