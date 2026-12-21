// Optional offline browser test: node archive_disc_motion_test.cjs (Playwright + Edge).
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    await page.waitForSelector('.specs');
    const title = page.locator('.identity h1');
    const first = await title.textContent();
    const third = await page.locator('.s2 .peek strong').textContent();
    const thirdArt = await page.locator('.s2 img').getAttribute('src');
    async function swap(selector) {
      return page.evaluate(selector => {
        document.querySelector(selector).click();
        function frame(key, end) {
          const animation = document.querySelector(key)?.getAnimations().find(a => a.constructor.name === 'Animation');
          if (!animation) return null;
          animation.pause();
          animation.currentTime = 60;
          return animation.effect.getKeyframes().at(end).translate.split(' ').map(parseFloat);
        }
        return { enter: frame('.case', 0), exit: frame('.departing', -1) };
      }, selector);
    }
    const forward = await swap('[data-act=nextDisc]');
    assert(forward.enter[0] > 0 && forward.exit[0] < 0);
    const back = await swap('[data-act=lastDisc]');
    assert(back.enter[0] < 0 && back.exit[0] > 0);
    assert.equal(await title.textContent(), first);
    await page.locator('.s2').hover();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.s2 .peek')).opacity === '1' && !document.querySelector('.s2 .peek').getAnimations().length);
    assert.equal(await title.textContent(), first);
    const origin = await page.evaluate(() => {
      const center = sel => {
        const box = document.querySelector(sel).getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2];
      };
      const unit = center('.unit');
      return center('.s2 .peek img').map((v, i) => v - unit[i]);
    });
    const picked = await swap('.s2');
    assert(picked.enter.every((v, i) => Math.abs(v - origin[i]) < 4), 'slide from actual preview');
    await page.mouse.move(0, 0);
    await page.evaluate(() => {
      for (const a of document.getAnimations()) if (a.playState === 'paused') a.play();
    });
    await page.waitForSelector('.departing', { state: 'detached' });
    const identity = async () => {
      await page.waitForSelector('.specs');
      assert.equal(await title.textContent(), third);
      assert.equal(await page.locator('.current b').textContent(), third);
      assert.equal(await page.locator('.case .labelArt').getAttribute('src'), thirdArt);
      assert.match(await page.locator('.catalog strong').textContent(), /003$/);
      assert.equal(await page.locator('#ring').count(), 1);
      return page.locator('#notes').innerText();
    };
    const notes = await identity();
    await page.evaluate(() => {
      for (let i = 0; i < 9; i++) document.querySelector('[data-act=nextDisc]').click();
    });
    await page.waitForSelector('.departing', { state: 'detached' });
    assert.equal(await identity(), notes);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.deepEqual(await swap('[data-act=nextDisc]'), { enter: null, exit: null });
    assert.equal(await title.textContent(), first);
    assert.deepEqual(errors, []);
    console.log('PASS opposite directions, artwork origin, rapid switching, reduced motion.');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
