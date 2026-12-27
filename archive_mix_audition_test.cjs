// Offline Edge regression. Only the whole-song candidates are simulated.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({
      offline: true, reducedMotion: 'reduce', viewport: { width: 1366, height: 768 },
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      window.clips = [];
      window.checks = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (time, offset, duration) {
        clips.push([offset, duration]);
        window.lastEnd = this.onended;
        return start.apply(this, arguments);
      };
      window.Worker = class extends Worker {
        postMessage(data, transfer) {
          if (data.recheck && data.x.length === 640000) {
            const highs = [[0, .25], [10, 10.5], [24, 25.5], [39.75, 40]].map(([start, end]) =>
              ({ start, end, mix: { reg: 'reg.mix', strength: '强弱待定', color: '暂不细分' } }));
            this.onmessage({ data: { out: { highs } } });
            return;
          }
          if (data.recheck) checks.push([data.first, data.x.length]);
          return super.postMessage(data, transfer);
        }
      };
    });
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#studio');
    const el = selector => page.locator(selector);
    const click = key => el('[data-act="' + key + '"]:visible').first().click();
    const play = n => el('[data-mix-row]').nth(n).click();
    const clips = () => page.evaluate(() => window.clips);
    const latest = async () => (await clips()).at(-1);
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await el('.albumtop [data-act=mixMap]').waitFor();
    await click('mixMap');
    assert.deepEqual(await clips(), []);
    await play(1);
    assert.deepEqual(await latest(), [9, 2.5]);
    assert.match(await el('.ruler .times').innerText(), /00:10\.00.*00:10\.50/);
    assert.match(await el('#playScope').innerText(), /带前后听一次/);
    await el('body:not(.running)').waitFor();
    assert.equal((await clips()).length, 1);
    await el('.ruler [data-act=save]').click();
    await click('marks');
    assert.equal(await el('#popup [data-mark] small').innerText(), '00:10.00–00:10.50');
    await page.keyboard.press('Escape');

    await click('studioLoop');
    await page.waitForFunction(() => clips.length >= 3);
    assert.deepEqual(await latest(), [10, .5]);
    await page.evaluate(() => { window.stale = lastEnd; });
    await click('mixMap');
    await play(2);
    assert.deepEqual(await latest(), [23, 3.5]);
    assert.deepEqual(await page.evaluate(() => checks.at(-1)), [24 * 16000, 1.5 * 16000]);
    await click('mixMap');
    await play(0);
    assert.deepEqual(await latest(), [0, 1.25]);
    await page.evaluate(() => stale());
    assert(await el('body.running').count(), 'a stale end event must not stop the new clip');
    await click('play');
    assert.equal(await el('body.running').count(), 0);
    await click('mixMap');
    await play(3);
    assert.deepEqual(await latest(), [38.75, 1.25]);
    const count = (await clips()).length;
    await el('body:not(.running)').waitFor();
    assert.equal((await clips()).length, count);
    assert.equal(await el('footer [data-act=loop]').getAttribute('aria-pressed'), 'true');
    await click('mixMap');
    await play(1);
    await page.evaluate(() => { window.stale = lastEnd; });
    await click('nextTrack');
    await page.evaluate(() => stale());
    assert.equal(await el('[data-act=mixMap]').textContent(), '标记混声');
    assert(await el('body.running').count());
    assert.match(await el('#playScope').innerText(), /整曲/);
    assert.deepEqual(errors, []);
    console.log('PASS mixed-register preview, one pass, margins, selection, favorites and stale callbacks');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
