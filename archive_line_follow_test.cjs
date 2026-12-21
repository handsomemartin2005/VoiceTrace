// Optional offline browser regression. Run with Playwright and Edge: node archive_line_follow_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

async function exercise(p) {
  const lead = p.locator('.lyrics .lead');
  const position = () => lead.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.y + r.height / 2;
  });
  const settle = () => p.locator('.lyrics').evaluate(async el => {
    await Promise.all(el.getAnimations({ subtree: true }).filter(a => !(a instanceof CSSTransition)).map(a => a.finished));
  });
  // Measure the new lead in the seek event, before the next frame.
  const seek = seconds => p.evaluate(value => {
    const bar = document.querySelector('#progress');
    bar.value = value;
    for (const name of ['input', 'change']) bar.dispatchEvent(new Event(name, { bubbles: true }));
    const rect = document.querySelector('.lyrics .lead').getBoundingClientRect();
    return rect.y + rect.height / 2;
  }, seconds);
  const center = await position();
  await p.locator('.lyrics .lead').hover();
  await p.evaluate(() => {
    const y = () => {
      const r = document.querySelector('.lyrics [data-line="4"]').getBoundingClientRect();
      return r.y + r.height / 2;
    };
    document.addEventListener('pointerup', () => { window.dropY = y(); }, { capture: true, once: true });
    document.addEventListener('pointerup', () => { window.dropGap = y() - window.dropY; }, { once: true });
  });
  const rect = await lead.boundingBox();
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2 - 80, { steps: 6 });
  await p.mouse.up();
  await p.mouse.move(0, 0);
  assert.equal(await lead.getAttribute('data-line'), '4');
  assert(Math.abs(await p.evaluate(() => window.dropGap)) < 1, 'release should not snap back first');
  await settle();
  await seek(16);
  await settle();
  assert((await seek(21)) > center + 20, 'next line should start below center');
  await settle();
  assert(Math.abs(await position() - center) < 1);
  assert((await seek(17)) < center - 20, 'previous line should start above center');
  // Interrupt a transition, then seek to a distant phrase and back.
  await seek(21);
  await seek(39);
  await seek(14);
  await settle();
  assert(Math.abs(await position() - center) < 1);

  await p.evaluate(() => {
    const box = document.querySelector('.lyrics');
    window.crossings = [];
    new MutationObserver(() => {
      const lines = box.querySelectorAll('.lead'), live = lines[0].querySelector('.live');
      const rect = lines[0].getBoundingClientRect();
      window.crossings.push({
        line: +lines[0].dataset.line, count: lines.length,
        start: rect.y + rect.height / 2,
        syllable: live && +live.dataset.syl,
        time: document.querySelector('#progress').valueAsNumber
      });
    }).observe(box, { childList: true });
  });
  await p.locator('[data-act=play]').click();
  await p.waitForFunction(() => document.querySelector('#progress').valueAsNumber >= 26);
  await p.locator('[data-act=play]').click();
  const crossings = await p.evaluate(() => window.crossings);
  assert.deepEqual(crossings.map(x => x.line), [3, 4, 5]);
  for (const x of crossings) {
    assert.equal(x.count, 1);
    assert(x.start > center + 20);
    assert.equal(Math.floor(x.time / 5), x.line);
    if (x.time % 5 < .48) assert.equal(x.syllable, 0);
  }
  await settle();
  await p.emulateMedia({ reducedMotion: 'reduce' });
  assert(Math.abs((await seek(21)) - center) < 1);
  assert.equal(await lead.getAttribute('data-line'), '4');
  console.log('PASS forward and reverse moves, interrupted seeks, 14–26 s crossings and reduced motion.');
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
