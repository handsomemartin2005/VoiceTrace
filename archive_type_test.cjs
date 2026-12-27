// Optional offline browser test: node archive_type_test.cjs (Playwright + Edge)
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function exercise(browser, width, height, scale = 1) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  const errors = [];
  const act = key => page.locator('[data-act="' + key + '"]:visible').first().click();
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => { if (req.resourceType() === 'font') errors.push('external font'); });
  await page.route(/^https?:/, route => route.abort());
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const draw = proto.fillText;
    // A chart repaint starts with the axis labels. Track their extents in CSS pixels.
    let previous;
    proto.fillText = function (value, x, y, ...args) {
      if (this.canvas.closest('.chart')) {
        const width = this.measureText(value).width;
        if (this.textAlign === 'right' || y === 12) {
          const vertical = this.textAlign === 'right';
          const start = vertical ? y - 6 : x - width / 2;
          const end = vertical ? y + 6 : x + width / 2;
          if (previous?.vertical === vertical &&
              (vertical ? end <= previous.end && end > previous.start : start >= previous.start && start < previous.end))
            window.axisError = 'overlap at ' + value;
          if (vertical ? x < width : end > this.canvas.clientWidth) window.axisError = 'clipped ' + value;
          previous = { start, end, vertical };
          window.hasTimeLabels ||= !vertical;
        }
      }
      return draw.call(this, value, x, y, ...args);
    };
  });
  await page.goto(pathToFileURL(path.join(__dirname, 'index.html')).href + '#cover');
  await page.waitForSelector('#enterArchive');
  if (scale === 2) {
    // Emulate a 1366 x 768 screen at 200% with the preferred Latin face unavailable.
    await page.evaluate(() => {
      const root = document.documentElement;
      root.style.setProperty('--type', getComputedStyle(root).getPropertyValue('--type').replace('Bahnschrift', 'UnavailableFont'));
    });
  }
  async function check(name, heading, controls) {
    const issues = await page.evaluate(({ heading, controls }) => {
      const failures = [];
      const title = document.querySelector(heading);
      title.textContent = '第 12 遍 · Ensemble / 中文练声 VeryLongTitle'.repeat(8);
      for (const el of document.querySelectorAll(controls)) {
        if (!el.clientWidth) continue;
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1)
          failures.push('clipped ' + (el.dataset.act || el.className || el.tagName));
      }
      if (document.documentElement.scrollWidth > innerWidth + 1) failures.push('horizontal scroll');
      for (const el of document.querySelectorAll('.micro,.catalog small,.current .text small,.tabs sup,.scale'))
        if (el.clientWidth && parseFloat(getComputedStyle(el).fontSize) < 11) failures.push('too small ' + el.className);
      if (window.axisError) failures.push(window.axisError);
      return failures;
    }, { heading, controls });
    errors.push(...issues.map(issue => name + ' ' + issue));
  }
  await check('cover', '.coverTrack span', '.coverTrack b,.enterText');
  await page.locator('#enterArchive').press('Enter');
  await page.waitForSelector('.specs');
  await check('home', '.identity h1', '.mast,header nav button,.actions button,.tabs button,.specs b,#interval,.catalog .skip');
  await act('studio');
  await page.getByRole('button', { name: '专业', exact: true }).click();
  await page.waitForSelector('.digest h2');
  assert(await page.evaluate(() => window.hasTimeLabels), 'time scale visible');
  await check('studio', '.albumtop h1', '.albumtop button,.meta span:first-child,.tools button,.times');
  for (const key of ['more', 'less', 'fit']) await act(key);
  await page.locator('[data-view=volume]').click();
  assert(await page.evaluate(() => window.hasTimeLabels && !window.axisError), 'readable axes');
  await act('home');
  await act('sing');
  await check('sing', '.lyTop b', '.lyTop button,.practice button,#now,.middle > span,#rate');
  const times = await page.locator('#now').evaluate(el => ['11:11', '00:08', '22:42'].map(time => {
    el.textContent = time;
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().width;
  }));
  assert(times[0] > 0 && Math.max(...times) - Math.min(...times) < 0.1, 'stable time width');
  await page.close();
  assert.deepEqual(errors, [], width + 'px ' + errors.join(', '));
  console.log('Archive type OK', width, height, scale);
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    for (const size of [[1366, 768], [390, 844], [320, 640], [683, 384, 2]]) await exercise(browser, ...size);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
