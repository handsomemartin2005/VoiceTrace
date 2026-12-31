// Offline browser regression. Only the bundled demo and a generated silent clip.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function exercise(browser, touch) {
  const page = await browser.newPage({
    viewport: touch ? {width: 390, height: 844} : {width: 1366, height: 768},
    hasTouch: touch, isMobile: touch, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/, r => r.abort());
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      getUserMedia: () => Promise.reject(new DOMException('No test microphone', 'NotAllowedError')),
    }});
  });
  const el = selector => page.locator(selector);
  const hit = selector => touch ? el(selector).tap() : el(selector).press('Enter');
  const name = () => el('.identity h1').innerText();
  await page.goto(pathToFileURL(__dirname + '/index.html').href);
  await el('.specs').waitFor();
  assert.equal(await el('#cover').count(), 0);
  assert(await el('.cabinet .case .labelArt').isVisible());
  assert.equal(await name(), '暮色航线');
  for (const width of touch ? [320, 390, 768] : [901, 1024, 1366]) {
    await page.setViewportSize({ width, height: touch ? 844 : 768 });
    assert(await el('header').evaluate(h => h.scrollWidth <= h.clientWidth + 1 &&
      [...h.querySelectorAll('.discActions button')].every(n => {
        const b = n.getBoundingClientRect();
        return n.clientWidth >= n.scrollWidth - 1 && b.height >= 40 && b.right <= innerWidth;
      })), 'practice shortcuts fit ' + width);
  }
  await hit('[data-act=nextDisc]');
  assert.equal(await name(), '蓝色回声');
  assert.equal(await el('.departing').count(), 0);
  await hit('#startDemo');
  await el('.lessonPlot').waitFor();
  await page.keyboard.press('Escape');
  await hit('#startRecord');
  await el('#popup [role=alert]').waitFor();
  await hit('#popup [data-act=import]');
  assert.equal(await el('#importTarget input:checked').getAttribute('value'), 'feedback');
  await page.keyboard.press('Escape');
  await hit('header [data-act=import]');
  assert.equal(await el('#importTarget input:checked').getAttribute('value'), 'home');
  await page.keyboard.press('Escape');
  await hit('header [data-act=studio]');
  await el('.chart').waitFor();
  await hit('.mast');
  assert.equal(await name(), '蓝色回声');
  assert.equal(await el('#cover').count(), 0);
  await hit('#startImport');
  const clip = Buffer.alloc(44 + 2 * 16000 * 2);
  clip.write('RIFF'); clip.writeUInt32LE(clip.length - 8, 4); clip.write('WAVEfmt ', 8);
  clip.writeUInt32LE(16, 16); clip.writeUInt16LE(1, 20); clip.writeUInt16LE(1, 22);
  clip.writeUInt32LE(16000, 24); clip.writeUInt32LE(32000, 28);
  clip.writeUInt16LE(2, 32); clip.writeUInt16LE(16, 34);
  clip.write('data', 36); clip.writeUInt32LE(clip.length - 44, 40);
  await page.setInputFiles('#choose', { name: 'silence.wav', mimeType: 'audio/wav', buffer: clip });
  await el('.feedback-page').waitFor();
  await page.goBack();
  assert.equal(await name(), 'silence.wav');
  assert.equal(await el('#cover').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    await exercise(browser, false);
    await exercise(browser, true);
    console.log('PASS #249 archive landing, practice, keyboard, touch, reduced motion and return');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
