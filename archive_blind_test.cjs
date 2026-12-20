// Optional browser test. Run with Playwright and Edge: node archive_blind_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function fixture() {
  const samples = 6.5 * 16000, wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * (i < 80000 ? 440 : 660) * i / 16000)), 44 + i * 2);
  return { name: '合成&测试'.repeat(9) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function observeSources(page) {
  await page.evaluate(() => {
    const active = new Set(), create = AudioContext.prototype.createBufferSource;
    const log = window.testAudio = { starts: [], active: 0, maximum: 0 };
    AudioContext.prototype.createBufferSource = function () {
      const node = create.call(this), start = node.start.bind(node), stop = node.stop.bind(node);
      function end() {
        active.delete(node);
        log.active = active.size;
      }
      node.addEventListener('ended', end);
      node.stop = (...args) => { stop(...args); end(); };
      node.start = (...args) => {
        start(...args);
        active.add(node);
        log.active = active.size;
        log.maximum = Math.max(log.maximum, log.active);
        const x = node.buffer.getChannelData(0);
        let cycles = 0;
        for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) cycles++;
        log.starts.push({ samples: x.length, hz: node.buffer.sampleRate, rate: node.playbackRate.value, cycles });
      };
      return node;
    };
  });
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, hasTouch: true });
    await page.route(/^https?:/, route => route.abort());
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(__dirname + '/index.html').href);
    await page.click("#enterArchive");
    await page.waitForSelector('.specs');
    const el = s => page.locator(s), button = key => el('[data-act="' + key + '"]:visible').first();
    const press = key => button(key).click();
    const active = () => page.evaluate(() => testAudio.active);
    const current = () => page.evaluate(() =>
      ['h1', '#interval', '#fav', '#rate', '#progress', '[data-act=loop]'].map(s => {
        const n = document.querySelector(s);
        return n.getAttribute('aria-pressed') ?? n.value ?? n.textContent;
      }));
    const fits = async () => assert(await el('#popup').evaluate(d => d.scrollWidth <= d.clientWidth + 1));
    for (let i = 0; i < 4; i++) {
      if (i) await press('next');
      await press('save');
      if (i) continue;
      await press('marks');
      assert(await el('#blindBegin').isDisabled());
      assert.match(await el('#popup').innerText(), /至少收藏两段/);
      await press('close');
    }
    await press('import');
    const wav = fixture();
    await page.setInputFiles('#choose', wav);
    await page.getByRole('heading', { name: wav.name }).waitFor();
    await press('save');
    await press('next');
    await press('save');
    await page.selectOption('#rate', '1.25');
    assert.equal(await el('#fav').innerText(), '6');
    const original = await current();
    await observeSources(page);
    for (const n of [2, 3, 5]) {
      if (n === 5) await page.setViewportSize({ width: 320, height: 480 });
      await press('marks');
      const saved = await el('#popup [data-mark]').allTextContents();
      await el('#blindBegin').press('Enter');
      const boxes = el('#blindPanel input');
      assert.equal(await boxes.count(), 6);
      await boxes.nth(5).press('Space');
      assert(await el('#blindStart').isDisabled());
      for (let j = 0; j < n - 1; j++) await boxes.nth(j).check();
      if (n === 5) assert(await boxes.nth(4).isDisabled());
      await fits();
      // Force opposite permutations in the first two-item rounds.
      if (n === 2) await page.evaluate(() => {
        const random = Math.random;
        let draws = [0, 0.99];
        Math.random = () => draws.shift() ?? random();
      });
      await el('#blindStart').press('Enter');
      await fits();
      assert.equal(await el('[data-hear]').count(), n);
      const hidden = await el('#popup').evaluate(d => ({
        names: d.innerHTML + document.title,
        background: ['main', 'footer'].map(s => getComputedStyle(document.querySelector(s)).visibility),
        color: getComputedStyle(d, '::backdrop').backgroundColor
      }));
      assert.doesNotMatch(hidden.names + await el('body').ariaSnapshot(), /合成|暮色|00:|\.wav|封面|推荐/);
      assert.deepEqual(hidden.background, ['hidden', 'hidden']);
      assert.match(hidden.color, /^rgb\(/);
      const heard = [];
      for (let j = 0; j < n; j++) {
        const listen = el('[data-hear]').nth(j);
        await listen.tap();
        const first = await page.evaluate(() => testAudio.starts.at(-1));
        assert.deepEqual([first.samples, first.hz, first.rate], [24000, 16000, 1]);
        await listen.press('Enter');
        assert.deepEqual(await page.evaluate(() => testAudio.starts.at(-1)), first);
        heard.push(first.cycles);
      }
      await el('#blindStop').tap();
      assert.equal(await active(), 0);
      await el('[data-hear]').first().tap();
      await el('[data-prefer]').last().press('Enter');
      assert.equal(await active(), 0);
      assert.match(await el('#blindPanel p').innerText(), new RegExp('本轮偏好 0' + n));
      const result = await el('.blindResult').allTextContents();
      assert.equal(result.length, n);
      assert(result.at(-1).includes('✓'));
      const imported = result.findIndex(row => row.includes(wav.name));
      assert(imported >= 0 && result[imported].includes('00:05.00–00:06.50'));
      assert(Math.abs(heard[imported] - 990) <= 2, 'The 660 Hz excerpt must match the revealed number');
      await fits();
      await el('#blindAgain').tap();
      assert.equal(await el('[data-hear]').count(), n);
      assert.doesNotMatch(await el('#popup').innerHTML(), /合成|暮色|00:|\.wav|✓/);
      await el('[data-hear]').first().press('Enter');
      if (n === 2) {
        const next = await page.evaluate(() => testAudio.starts.at(-1));
        assert.equal(next.cycles, heard[1], 'The next round reshuffles the same two excerpts');
      }
      if (n === 3) {
        await page.waitForFunction(() => testAudio.active === 0);
        assert.match(await el('#blindStatus').innerText(), /已播完/);
        await el('[data-prefer]').first().tap();
        await el('#blindSelect').tap();
        assert.equal(await el('#blindPanel input:checked').count(), 3);
        await el('#blindStart').tap();
        await el('[data-hear]').first().tap();
      }
      if (n === 2) await press('close');
      else await page.keyboard.press('Escape');
      await el('#popup').waitFor({ state: 'hidden' });
      assert.equal(await active(), 0);
      assert.deepEqual(await current(), original);
      await press('marks');
      assert.deepEqual(await el('#popup [data-mark]').allTextContents(), saved);
      await press('close');
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await press('play');
    assert.equal(await active(), 1);
    await press('marks');
    await el('#blindBegin').click();
    assert.equal(await active(), 0, 'Ordinary playback must pause before a blind audition');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => testAudio.maximum), 1);
    assert.deepEqual(errors, []);
    console.log('PASS V3 blind favorites: 2/3/5, cross-track PCM, anonymity, replay, reveal, stop, close and Esc.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1 });
