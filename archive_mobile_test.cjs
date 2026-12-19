// Optional browser test. Run with Playwright and Edge: node archive_mobile_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function fixture() {
  const samples = 8 * 16000, wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(7400 * Math.sin(2 * Math.PI * 440 * i / 16000)), 44 + i * 2);
  return { name: '合成练声片段'.repeat(6) + '.wav', mimeType: 'audio/wav', buffer: wav };
}

async function layout(page, width, height, desktop = false) {
  await page.setViewportSize({ width, height });
  const short = height < 280;
  const issues = await page.evaluate(async ({ desktop, short }) => {
    const el = s => document.querySelector(s), errors = [];
    window.scrollTo(0, 0);
    await Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {})));
    for (const selector of ['html', 'main', 'header', '.paper', '.lyrics', '.practice', 'footer']) {
      const n = el(selector);
      if (n.scrollWidth > n.clientWidth + 1) errors.push(selector + ' overflow');
    }
    if (!!el('.cabinet').offsetWidth !== desktop) errors.push('cabinet');
    const controls = ['.lyTop button', '.practice [data-act=phrases]', '.practice [data-act=only]',
      '.transport [data-act=prev]', '.transport .play', '.transport [data-act=next]', '[data-act=loop]', '#rate'];
    const boxes = [];
    for (const s of [...controls, '.lyrics .lead', '#now', '.middle > span', '#progress']) {
      const n = el(s), r = n.getBoundingClientRect();
      if (!r.width || !r.height || r.left < -1 || r.right > innerWidth + 1 || r.top < -1 ||
          (!short && r.bottom > innerHeight + 1)) errors.push(s + ' clipped');
      if (!desktop && controls.includes(s) && Math.min(r.width, r.height) < 44) errors.push(s + ' too small');
      if (!short && !n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
        errors.push(s + ' covered');
      for (const [key, q] of boxes)
        if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom)
          errors.push(s + ' overlaps ' + key);
      boxes.push([s, r]);
    }
    if (short && document.documentElement.scrollHeight <= innerHeight) errors.push('no scrolling');
    return errors;
  }, { desktop, short });
  assert.deepEqual(issues, [], width + 'x' + height + ': ' + issues.join(', '));
  if (short) {
    await page.locator('#rate').scrollIntoViewIfNeeded();
    assert(await page.evaluate(() => scrollY > 0));
  }
}

async function exercise(page, line) {
  const tap = k => page.locator('[data-act="' + k + '"]:visible').first().tap();
  const lead = () => page.locator('.lyrics .lead').getAttribute('data-line');
  assert.equal(+(await lead()), line);
  await tap('next'); assert.equal(+(await lead()), line + 1);
  await tap('prev'); assert.equal(+(await lead()), line);
  await tap('phrases');
  assert.equal(await page.locator('#popup [data-line]').count(), line ? 8 : 2);
  await page.locator('#popup [data-act=close]').tap();
  const loop = page.locator('[data-act=loop]');
  await tap('loop'); assert.equal(await loop.getAttribute('aria-pressed'), 'false');
  await tap('loop'); assert.equal(await loop.getAttribute('aria-pressed'), 'true');
  await page.selectOption('#rate', '1.25');
  await tap('only');
  await page.waitForFunction(start => +document.querySelector('#progress').value > start + 4.2, line * 5);
  await page.waitForFunction(start => document.body.classList.contains('running') &&
    Math.abs(+document.querySelector('#progress').value - start) < 1, line * 5);
  assert.equal(+(await lead()), line);
  await page.selectOption('#rate', '0.75');
  await tap('play'); assert.equal(await page.locator('#tracksub').textContent(), '已暂停');
  await tap('play'); await page.waitForSelector('body.running');
  await tap('play');
  await page.locator('.lyTop [data-act=home]').tap();
  await page.waitForSelector('.waveBox');
  assert.equal(await page.locator('#rate').inputValue(), '0.75');
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#sing');
    await page.waitForSelector('.lyrics .lead');
    const sizes = [[320, 568], [360, 780], [390, 844], [320, 480], [320, 240], [568, 320], [844, 390], [768, 1024]];
    for (const size of sizes) await layout(page, ...size);
    await layout(page, 360, 780);
    await exercise(page, 3);
    await page.locator('header [data-act=import]').tap();
    const wav = fixture();
    await page.setInputFiles('#choose', wav);
    await page.getByRole('heading', { name: wav.name }).waitFor();
    await page.locator('.tabs [data-act=sing]').tap();
    for (const size of sizes) await layout(page, ...size);
    await layout(page, 320, 568);
    await exercise(page, 0);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForSelector('.cabinet');
    await page.locator('.tabs [data-act=sing]').tap();
    await layout(page, 1366, 768, true);
    assert.deepEqual(errors, []);
    console.log('PASS V3 touch practice, demo and imported WAV, portrait, short screen, landscape and desktop.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1 });
