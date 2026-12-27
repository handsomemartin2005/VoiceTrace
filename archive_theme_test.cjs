// Optional real browser check. Use the project's existing Playwright setup with Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { chromium } = require('playwright');

function luminance(rgb) {
  const [r, g, b] = rgb.map(channel => {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function exercise(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  const failures = [], errors = [];
  const act = key => page.locator('[data-act="' + key + '"]:visible').first().click();
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/, route => route.abort());
  await page.goto(pathToFileURL(path.join(__dirname, 'index.html')).href + '#cover');
  await page.waitForSelector('#enterArchive');
  async function check(name, surface, labels) {
    await page.mouse.move(0, 0);
    const frame = await page.screenshot({ animations: 'disabled' });
    const { rgb, samples } = await page.evaluate(async ({ image, surface, labels }) => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + image)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0); bitmap.close();
      // Sample the surface away from text. A button may have its own opaque fill.
      const root = document.querySelector(surface);
      const box = root.getBoundingClientRect();
      const rgb = [...ctx.getImageData(box.x + 6, box.y + 6, 1, 1).data].slice(0, 3);
      const samples = labels.map(selector => {
        const label = document.querySelector(selector);
        let background = rgb;
        for (let el = label; el && el !== root; el = el.parentElement) {
          const fill = getComputedStyle(el).backgroundColor;
          if (fill.startsWith('rgb(')) {
            background = fill.match(/\d+/g).map(Number);
            break;
          }
        }
        return [selector, getComputedStyle(label).color.match(/\d+/g).map(Number), background];
      });
      return { rgb, samples };
    }, { image: frame.toString('base64'), surface, labels });
    const scores = [];
    if (luminance(rgb) > 0.14) failures.push(name + ': light surface ' + rgb);
    for (const [selector, fg, bg] of samples) {
      const a = luminance(fg), b = luminance(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      scores.push(ratio);
      if (ratio < 4.5) failures.push(name + ' ' + selector + ' contrast ' + ratio.toFixed(2));
    }
    console.log(width, name, rgb.join(', '), 'min contrast', Math.min(...scores).toFixed(2));
  }
  await check('cover', '#cover', ['.sleeveTitle strong', '.coverTrack b']);
  await page.locator('#enterArchive').press('Enter');
  await page.waitForSelector('.specs');
  await check('home', '.paper', ['h1', '.tabs .picked', '.micro', '.scale', '.sheet p', '.actions .solid']);
  await check('player', 'footer', ['#now', '#rate']);
  const primary = page.locator('.actions .solid');
  await primary.focus();
  assert(await primary.evaluate(el => {
    const style = getComputedStyle(el);
    return style.outlineStyle !== 'none' && style.outlineColor !== style.backgroundColor;
  }), 'keyboard focus on the primary control');
  await act('studio');
  await page.getByRole('button', { name: '专业', exact: true }).click();
  await page.waitForSelector('.digest h2');
  await check('studio', 'body', ['.albumtop h1', '.digest h2', '.digest p', '.hear']);
  await act('home');
  await act('sing');
  await check('sing', '.paper', ['.lyrics .lead', '.lyrics button:not(.lead)', '.lyTop b', '.lyrics .live']);
  const next = page.locator('.lyrics .lead + button');
  const color = el => el.evaluate(n => getComputedStyle(n).color);
  const resting = await color(next);
  await next.hover();
  assert.notEqual(await color(next), resting);
  assert.notEqual(await color(next), await color(page.locator('.lyrics .lead')));
  await act('library');
  await check('library', '.paper', ['.library h1', '.library small']);
  await act('queue');
  await check('queue', '#popup', ['.queueList button[aria-current]', '.queueList small']);
  await act('close');
  await act('settings');
  await check('settings', '#popup', ['#popup h2', '.prefs label']);
  await page.close();
  assert.deepEqual(errors, []);
  return failures;
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const failures = [];
    for (const [w, h] of [[1366, 768], [390, 844]]) failures.push(...await exercise(browser, w, h));
    assert.deepEqual(failures, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
