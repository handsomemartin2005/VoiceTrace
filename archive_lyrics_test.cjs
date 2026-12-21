// Optional browser regression. Run with Playwright and Edge: node archive_lyrics_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const url = pathToFileURL(__dirname + '/index.html').href + '#sing';
const row = (p, n) => p.locator('.lyrics [data-line="' + n + '"]');
const blur = line => line.evaluate(el => {
  const filter = getComputedStyle(el).filter;
  if (filter === 'none') return 0;
  return Number(filter.match(/blur\(([\d.]+)px\)/)?.[1]);
});

async function current(p, n) {
  await p.waitForSelector('.lyrics .lead[data-line="' + n + '"]');
  assert.equal(await p.locator('.lyrics .lead').count(), 1);
  assert.equal(await blur(row(p, n)), 0, 'current line must be sharp');
}

async function depth(p) {
  await current(p, 3);
  const near = await blur(row(p, 4)), far = await blur(row(p, 5));
  assert(near > 0 && far > near, 'successive lines should become softer');
  assert.equal(await blur(row(p, 2)), near);
  assert.equal(await blur(row(p, 1)), far);
}

async function desktop(p) {
  await depth(p);
  for (const n of [4, 5]) {
    const line = row(p, n), idle = await blur(line);
    await line.hover();
    const hovered = await blur(line);
    assert(hovered > 0 && hovered < idle, 'hover should only partially sharpen a line');
    await current(p, 3);
    await p.mouse.move(0, 0);
    assert.equal(await blur(line), idle);
  }
  await row(p, 3).focus();
  await p.keyboard.press('Tab');
  assert(await row(p, 4).evaluate(el => el.matches(':focus-visible') &&
    getComputedStyle(el).outlineStyle !== 'none'));
  assert.equal(await blur(row(p, 4)), 0, 'keyboard focus must be legible');

  const { x, y } = await row(p, 3).boundingBox();
  await p.mouse.move(x + 60, y + 15);
  await p.mouse.down();
  await p.mouse.move(x + 60, y - 65, { steps: 6 });
  await p.mouse.up();
  await current(p, 4);
  await row(p, 4).hover();
  await p.mouse.wheel(0, -100);
  await current(p, 3);

  // Cross the demo's 20 s line boundary using actual playback.
  await p.locator('#progress').fill('19.75');
  await p.locator('[data-act=play]').click();
  await p.waitForSelector('.lyrics [data-line="4"] .live');
  await current(p, 4);
  assert.equal(await p.locator('.lyrics .live').count(), 1);
}

async function mobile(p) {
  await p.locator('header [data-act=settings]').click();
  await p.locator('#prefSize').selectOption('large');
  await p.locator('#popup [data-act=close]').click();
  await depth(p);
  const { x, y, width, height } = await row(p, 3).boundingBox();
  const session = await p.context().newCDPSession(p);
  for (let i = 0; i <= 8; i++) {
    await session.send('Input.dispatchTouchEvent', {
      type: i ? 'touchMove' : 'touchStart',
      touchPoints: [{ x: x + width / 2, y: y + height / 2 - 10 * i }]
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await current(p, 4);
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    for (const [width, height, test] of [[1366, 768, desktop], [390, 844, mobile]]) {
      const page = await browser.newPage({ viewport: { width, height },
        isMobile: test === mobile, hasTouch: test === mobile });
      await page.route(/^https?:/, route => route.abort());
      await page.goto(url);
      await test(page);
      await page.close();
    }
    console.log('PASS lyric depth, hover, keyboard, drag, wheel, playback and large touch layout.');
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1 });
