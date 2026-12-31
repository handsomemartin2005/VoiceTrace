// Offline interaction test, using only a silent file and the bundled synthetic demo.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function silentClip() {
  const bytes = 8 * 16000 * 2, wav = Buffer.alloc(bytes + 44);
  wav.write('RIFF'); wav.writeUInt32LE(bytes + 36, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(bytes, 40);
  return { name: 'silence.wav', mimeType: 'audio/wav', buffer: wav };
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => { errors.push('Network request'); return route.abort(); });
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    const el = css => page.locator(css);
    await el('header [data-act=import]').click();
    await page.setInputFiles('#choose', silentClip());
    await page.getByRole('heading', {name:'silence.wav'}).waitFor();
    await el('.specs').waitFor();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('#interval').textContent.startsWith('00:05.'));
    await el('.specs').waitFor();
    const current = () => page.evaluate(() => ['.identity h1', '#interval', '#notes', '#progress']
      .map(s => document.querySelector(s).value ?? document.querySelector(s).textContent));
    const original = await current();

    // Observe the real Web Audio output nodes without replacing their playback.
    await page.evaluate(() => {
      const proto = AudioBufferSourceNode.prototype, start = proto.start, stop = proto.stop;
      const active = window.activeSources = new Set();
      proto.start = function (...args) {
        active.add(this);
        this.addEventListener('ended', () => active.delete(this), { once: true });
        return start.apply(this, args);
      };
      proto.stop = function (...args) { active.delete(this); return stop.apply(this, args); };
    });
    const sound = () => page.evaluate(() => [...window.activeSources].map(n => [
      n.buffer.duration, n.loop, n.buffer.getChannelData(0).some(x => x !== 0)
    ]));
    const dialog = el('#popup');
    const button = name => dialog.getByRole('button', { name, exact: true });
    async function open() {
      await el('header [data-act=settings]').press('Enter');
      await button('五秒入门练习').press('Enter');
      assert.match(await dialog.innerText(), /暮色航线.*合成示范/);
      assert.equal(await dialog.getByRole('img', {name:/音高/}).count(), 1);
      assert.equal(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth), true);
    }
    await open();
    assert.deepEqual(await sound(), []);
    await page.keyboard.press('Enter');
    assert.deepEqual(await sound(), [[5, false, true]]);
    await button('下一步').click();
    assert.deepEqual(await sound(), []);
    await button('听最后一秒').press('Enter');
    assert.deepEqual(await sound(), [[1, false, true]]);
    await button('循环练这句').waitFor();
    await page.keyboard.press('Enter');
    assert.deepEqual(await sound(), [[5, true, true]]);
    await button('停止循环').click();
    assert.deepEqual(await sound(), []);
    await button('循环练这句').click();
    await button('重新开始').click();
    assert.deepEqual(await sound(), []);
    await button('听这 5 秒').click();
    await page.keyboard.press('Escape');
    assert.deepEqual(await sound(), []);
    assert.deepEqual(await current(), original);

    // A muted lesson should explain the silence before the first play.
    // Step changes and closing must not silently restore or start audio.
    const slider = el('footer #vol');
    const mute = () => slider.evaluate(v => {
      for (const value of [.37, 0]) {
        v.value = value;
        v.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await mute();
    await open();
    await button('下一步').click();
    await page.keyboard.press('Escape');
    assert.equal(await slider.inputValue(), '0');
    assert.deepEqual(await sound(), []);
    const labels = ['听这 5 秒', '听最后一秒', '循环练这句'];
    for (const [step, width, height] of [[0, 1366, 768], [1, 320, 568], [2, 568, 320]]) {
      await page.setViewportSize({ width, height });
      await mute();
      await open();
      for (let i = 0; i < step; i++) await button('下一步').click();
      assert.match(await dialog.getByRole('status').innerText(), /静音/);
      assert.equal(await button('恢复到 37%').count(), 1);
      assert.ok(await dialog.evaluate(d => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth));
      assert.equal(await slider.inputValue(), '0');
      await page.keyboard.press('Enter');
      assert.equal(await slider.inputValue(), '0.37');
      assert.deepEqual(await sound(), []);
      assert.equal(await button(labels[step]).evaluate(b => b === document.activeElement), true);
      await page.keyboard.press('Enter');
      assert.deepEqual(await sound(), [[step === 1 ? 1 : 5, step === 2, true]]);
      await page.keyboard.press('Escape');
      assert.deepEqual(await sound(), []);
      assert.deepEqual(await current(), original);
    }

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await open();
      await button('下一步').click();
      await button('下一步').click();
      await button('循环练这句').click();
      assert.deepEqual(await sound(), [[5, true, true]]);
      assert.ok(await dialog.evaluate(d => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth),
        'Lesson controls fit within ' + width + ' × ' + height);
      await button('关闭').click();
      assert.deepEqual(await sound(), []);
      assert.deepEqual(await current(), original);
    }
    assert.deepEqual(errors, []);
    console.log('PASS pitch lesson: isolated demo, full phrase, tail, repeat, keyboard, narrow layout and exit');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
