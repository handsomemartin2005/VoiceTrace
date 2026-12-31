// Optional offline browser test: node archive_track_resume_test.cjs (Playwright + Edge).
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  // Render canvases in software for repeatable, byte-exact pixel comparisons.
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', '--disable-accelerated-2d-canvas'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    const el = selector => page.locator(selector);
    const act = key => el('[data-act="' + key + '"]:visible').first().click();
    await page.waitForSelector('.specs');
    const snapshot = async () => {
      await page.waitForSelector('.digest .hear');
      return page.evaluate(() => {
        const get = s => document.querySelector(s);
        return {
          title: get('.albumtop h1').textContent,
          position: get('#progress').value,
          range: get('.times').textContent,
          zoom: get('output').textContent,
          view: get('.seg .on').dataset.view,
          assessment: get('.digest').innerText,
          pixels: get('.chart canvas').toDataURL(),
        };
      });
    };
    const library = async i => {
      await act('home');
      await act('library');
      const row = el('.library [data-track="' + i + '"]');
      if (i === 0) assert.match(await row.textContent(), /继续练习/);
      await row.click();
      await act('studio');
      assert(!await el('body.running').count());
    };
    const verify = async expected => {
      const shown = await snapshot();
      for (const key of Object.keys(expected))
        assert(shown[key] === expected[key], 'resume ' + key);
    };
    await act('studio');
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await act('next');
    await act('more');
    await el('.ruler [data-act=save]').click();
    const marked = await snapshot();
    await act('next');
    await act('more');
    const first = await snapshot();
    await library(1);
    await act('prev');
    await act('fit');
    await el('[data-view=volume]').click();
    const second = await snapshot();
    await library(0);
    await verify(first);
    await library(1);
    await verify(second);
    await act('studioOnce');
    await page.waitForFunction(t => +document.querySelector('#progress').value > Number(t) + .05, second.position);
    await act('play');
    await act('marks');
    await el('[data-mark="0"]').click();
    assert.equal((await snapshot()).range, marked.range);
    await act('queue');
    // The next snapshot can take seconds to calculate and read the canvas.
    // Observe the source at the instant it starts, before the playhead advances.
    await page.evaluate(() => {
      window.queueStarts = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const result = start.apply(this, args);
        if (this.context instanceof AudioContext)
          queueStarts.push([args[1] ?? 0, args[2], this.buffer.duration]);
        return result;
      };
    });
    await el('[data-queue="1"]').click();
    assert.equal((await snapshot()).range, '00:00.00 – 00:05.00');
    await page.waitForFunction(() => document.body.classList.contains('running') &&
      +document.querySelector('#progress').value > 0);
    assert.deepEqual(await page.evaluate(() => window.queueStarts), [[0, 40, 40]]);
    await el('#progress').evaluate(n => {
      n.value = n.max - .3;
      n.dispatchEvent(new Event('input'));
    });
    await page.waitForFunction(() => document.querySelector('.albumtop h1').textContent === '林间来信');
    assert.equal((await snapshot()).range, '00:00.00 – 00:05.00');
    await page.reload();
    // View history can restore the studio tab. A reload must still clear practice positions.
    if (await el('.albumtop').count()) await act('home');
    await act('library');
    assert(!await el('.library [data-track="1"]').getByText(/继续练习/).count());
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS #163');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
