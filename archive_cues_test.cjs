// Optional browser test. Run with Playwright and Edge: node archive_cues_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function fixture(frequency) {
  const samples = 10 * 16000, wave = Buffer.alloc(44 + samples * 2);
  wave.write('RIFF'); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(16000, 24); wave.writeUInt32LE(32000, 28);
  wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34);
  wave.write('data', 36); wave.writeUInt32LE(samples * 2, 40);
  let phase = 0;
  for (let i = 0; i < samples; i++) {
    const t = (i / 16000) % 5;
    const note = t < 1.6 ? .62 * Math.sin(2 * Math.PI * 5 * t)
      : t < 2.2 ? 0 : t < 2.6 ? (t - 2.2) * 10
      : t < 3.2 ? 4 : [2, 0, -2, -4, -2, 0, 2, 0, -2, -4][Math.floor((t - 3.2) / .18)] ?? 0;
    phase += 2 * Math.PI * frequency * 2 ** (note / 12) / 16000;
    const value = !frequency ? 0 : 12500 * Math.sin(phase) + 2600 * Math.sin(2 * phase);
    wave.writeInt16LE(Math.round(value), 44 + i * 2);
  }
  return { name: '合成&同名轨.wav', mimeType: 'audio/wav', buffer: wave };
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
    await observeSources(page);
    // Hold real selection replies for deterministic late completion, even after terminate().
    await page.evaluate(() => {
      window.held = [];
      window.Worker = class extends Worker {
        set onmessage(deliver) {
          super.onmessage = event => {
            if (event.data.out?.source?.startsWith('take-')) held.push({ deliver, event });
            else deliver(event);
          };
        }
      };
    });
    const pending = count => page.waitForFunction(n => held.length === n, count);
    const release = () => page.evaluate(() => {
      const { deliver, event } = held.shift();
      const out = event.data.out;
      deliver(event);
      return out.events.filter(e => ['pitch.vibrato', 'pitch.run', 'pitch.slide_up'].includes(e.id));
    });
    const importTrack = async frequency => {
      await press('import');
      await page.setInputFiles('#choose', fixture(frequency));
      await pending(1);
    };
    const compare = async () => {
      await press('marks');
      await el('#cueBegin').press('Enter');
      await fits();
    };
    const close = async () => {
      await page.keyboard.press('Escape');
      await el('#popup').waitFor({ state: 'hidden' });
      assert.equal(await active(), 0);
    };

    await importTrack(330);
    await press('save');
    await release();
    await press('next');
    await pending(1);
    const a = await release();
    await press('save');
    await compare();
    assert.equal(await el('[data-cue]').count(), 1, 'The second selection of the same track cannot match');
    assert.match(await el('#cueMatches').innerText(), /暂无同类候选/);
    await close();

    await importTrack(370);
    await press('save');
    await press('next');
    await pending(2);
    await press('save');
    await release(); // Old 0–5 s result arrives after switching to 5–10 s.
    const original = await current();
    await compare();
    assert.equal(await el('[data-cue]').count(), 0);
    const b = await release();
    await el('#cueRefresh').click();
    assert.deepEqual(b.map(e => e.id), ['pitch.vibrato', 'pitch.slide_up', 'pitch.run']);
    assert.equal(await el('#cueEvent option').count(), 3);
    await page.setViewportSize({ width: 320, height: 480 });
    for (const [i, name] of ['颤音', '上滑音', '快速转音'].entries()) {
      await page.selectOption('#cueEvent', String(i));
      await el('#cueRefresh').press('Enter');
      assert.equal(await el('#cueEvent').inputValue(), String(i));
      await fits();
      const rows = await el('#cueMatches section').allTextContents();
      assert.equal(rows.length, 3);
      assert(rows[0].includes('VT-005') && rows[0].includes(b[i].evidence));
      assert(rows[2].includes('VT-004') && rows[2].includes(a[i].evidence));
      const stamp = t => '00:' + t.toFixed(2).padStart(5, '0');
      assert(rows[0].includes(stamp(b[i].start) + ' – ' + stamp(b[i].end)));
      assert(rows[2].includes(stamp(a[i].start) + ' – ' + stamp(a[i].end)));
      for (const row of rows) assert(row.includes(name) && row.includes('合成&同名轨.wav'));
      for (const [selector, event] of [[0, b[i]], [2, a[i]]]) {
        await el('[data-cue]').nth(selector).tap();
        const last = await page.evaluate(() => testAudio.starts.at(-1));
        assert.equal(last.samples, Math.round(event.end * 16000) - Math.round(event.start * 16000));
        if (!i) {
          const frequency = last.cycles * last.hz / last.samples;
          assert(Math.abs(frequency - (selector ? 330 : 370)) < 3);
        }
      }
      await el('#cueStop').press('Enter');
      assert.equal(await active(), 0);
    }
    await page.selectOption('#cueMark', '2');
    assert.equal(await el('[data-cue]').count(), 0, 'Discarded worker result must not fill this favorite');
    await page.selectOption('#cueMark', '0');
    assert.equal(await el('[data-cue]').count(), 2);
    await el('[data-cue]').last().press('Enter');
    await close();
    assert.deepEqual(await current(), original);

    await importTrack(0);
    await press('save');
    // A stale-looking tag without the Worker's required voiced context is unusable.
    await page.evaluate(() => {
      const out = held[0].event.data.out;
      if (out.eligibility.referenceRanges.length) throw Error('Expected an unsupported silent selection');
      out.events.push({ id: 'pitch.vibrato', start: 1, end: 2, evidence: 'unsupported' });
    });
    await release();
    await compare();
    assert(await el('#cueEvent').isDisabled());
    assert.match(await el('#cueMatches').innerText(), /暂无可对听/);
    await close();
    await importTrack(330);
    await press('save');
    await press('marks');
    await el('[data-del]').last().click();
    assert((await release()).length > 0);
    assert.equal(await el('[data-mark]').count(), 5);
    await el('[data-del]').nth(3).click();
    await el('#cueBegin').click();
    await page.selectOption('#cueMark', '0');
    assert.equal(await el('[data-cue]').count(), 1);
    await el('[data-cue]').first().press('Enter');
    await press('close');
    assert.equal(await active(), 0);
    assert.equal(await page.evaluate(() => testAudio.maximum), 1);
    assert.deepEqual(errors, []);
    console.log('PASS V3 cross-track cues, real selection Worker, matching, playback, late results and deletion.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1 });
