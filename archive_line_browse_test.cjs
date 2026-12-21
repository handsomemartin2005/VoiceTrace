// Optional offline browser regression. Run with Playwright and Edge: node archive_line_browse_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

async function drag(p, distance) {
  const rect = await p.locator('.lyrics .lead').boundingBox();
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x, y - distance, {steps: 7});
  return {x, y};
}

async function exercise(p) {
  const browse = p.locator('[data-act=browseLines]');
  const center = async () => Number(await p.locator('.lyrics .lead').getAttribute('data-line'));
  const pos = () => p.locator('#progress').evaluate(bar => bar.valueAsNumber);
  const press = key => p.locator('[data-act="' + key + '"]:visible').first().click();
  const shift = async px => { await drag(p, px); await p.mouse.up(); };
  assert(await browse.isVisible(), 'a separate browse action is required');
  await p.locator('#progress').fill('18');
  await press('play');
  await browse.click();
  await shift(265);
  assert.equal(await center(), 6);
  assert.equal(await browse.textContent(), '回到正在唱的句子');
  await p.waitForFunction(() => document.querySelector('#progress').valueAsNumber > 20.1);
  assert.equal(await center(), 6, 'do not follow the playback clock while browsing');
  assert.equal(await p.locator('.lyrics .live').count(), 0);
  await browse.click();
  assert.equal(await center(), Math.floor(await pos() / 5));
  await press('play');
  const pause = await pos();
  await browse.click();
  await p.keyboard.press('ArrowLeft');
  assert.equal(await center(), Math.floor(pause / 5) - 1);
  assert.equal(await pos(), pause);
  await p.keyboard.press('Escape');
  assert.equal(await browse.getAttribute('aria-pressed'), 'false');
  await press('only');
  assert(Math.floor(await pos() / 5) === 3, 'original 15–20 s selection survives browsing');
  const loop = p.locator('[data-act=loop]');
  if (await loop.getAttribute('aria-pressed') !== 'true') await press('loop');
  await browse.click();
  await p.locator('.lyrics .lead').hover();
  await p.mouse.wheel(0, 120);
  await p.waitForSelector('.lyrics .lead[data-line="4"]');
  await p.locator('#progress').fill('19.8');
  await p.waitForFunction(() => document.querySelector('#progress').valueAsNumber < 16);
  assert.equal(await center(), 4);
  assert.equal(await p.locator('body.running').count(), 1);
  await browse.click();
  assert.equal(await center(), 3);
  await press('play');
  await shift(90);
  assert.equal(await pos(), 20);
  await browse.click();
  await shift(80);
  await p.locator('.lyrics .lead').click();
  assert.equal(await browse.getAttribute('aria-pressed'), 'false');
  assert.equal(await center(), 5);
  await browse.click();
  await press('queue');
  await p.locator('#popup [data-queue="1"]').click();
  assert.equal(await browse.getAttribute('aria-pressed'), 'false');
  assert.equal(await p.locator('.lyrics .lead').count(), 1);
  console.log('PASS live/paused browsing, selection, loop, seek on click, track reset and direct drag.');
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
