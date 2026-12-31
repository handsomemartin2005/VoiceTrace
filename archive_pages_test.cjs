// Offline V3 navigation with Playwright and Edge. Run node archive_pages_test.cjs.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#archive';

async function desktop(page) {
  const screen = () => page.locator('body').getAttribute('data-screen');
  async function wheel(selector, delta, expected) {
    await page.locator(selector).first().hover();
    await page.waitForTimeout(680); // separate wheel gestures
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(140);
    assert.equal(await screen(), expected, selector);
  }
  const initial = await page.locator('#interval').innerText();
  await wheel('.identity', 110, 'studio');
  await page.getByRole('button', { name: '专业', exact: true }).click();
  const times = page.locator('.ruler .times');
  assert.equal(await times.innerText(), initial);
  await wheel('.chart', 110, 'studio');
  const adjusted = await times.innerText();
  assert.notEqual(adjusted, initial);
  const [start, end] = await page.locator('[data-boundary]').evaluateAll(nodes =>
    nodes.map(n => Number(n.getAttribute('aria-valuenow'))));
  assert(start < 15 && end > 20, 'the chart expands the selection instead of turning the page');
  await wheel('.albumtop', 110, 'feedback');
  await page.locator('.feedback-page [data-act=detail]').click();
  await wheel('#popup', 110, 'feedback');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.feedback-page .times').innerText(), adjusted);
  await wheel('.feedback-page h1', -110, 'studio');
  assert.equal(await times.innerText(), adjusted);
  // Undo only the wheel edit. Browsing lyrics deliberately selects whole lines.
  await page.locator('[data-act=undoSelection]').click();
  assert.equal(await times.innerText(), initial);
  await wheel('.albumtop', 110, 'feedback');
  assert.equal(await page.locator('.feedback-page .times').innerText(), initial);
  await wheel('.feedback-page h1', 110, 'sing');
  await wheel('.lyrics .lead', 110, 'sing');
  assert.equal(await page.locator('.lyrics .lead').getAttribute('data-line'), '4');
  await wheel('.lyrics .lead', -110, 'sing');
  await wheel('.lyTop', 110, 'sing');
  await wheel('.lyTop', -110, 'feedback');
  await wheel('.feedback-page h1', -110, 'studio');
  assert.equal(await times.innerText(), initial);
  await wheel('.albumtop', -110, 'home');
  assert.equal(await page.locator('#interval').innerText(), initial);
}

async function buttons(page) {
  const press = name => page.locator('[data-act=' + name + ']:visible').first().click();
  const screen = () => page.locator('body').getAttribute('data-screen');
  const progress = () => page.locator('#progress').evaluate(n => n.valueAsNumber);
  assert(await page.locator('[data-act=pageUp]').isDisabled());
  await press('nextDisc');
  await press('next');
  const interval = await page.locator('#interval').innerText();
  const title = await page.locator('.identity h1').innerText();
  await page.evaluate(() => {
    window.startedClips = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.startedClips.push(args.slice(1));
      return start.apply(this, args);
    };
  });
  await press('play');
  const start = await progress();
  for (const [step, expected] of [['pageDown', 'studio'], ['pageDown', 'feedback'], ['pageDown', 'sing'],
      ['pageUp', 'feedback'], ['pageUp', 'studio'], ['pageUp', 'home']]) {
    await press(step);
    assert.equal(await screen(), expected);
    if (expected === 'sing') assert(await page.locator('[data-act=pageDown]').isDisabled());
    if (expected === 'feedback') assert.equal(await page.locator('.times').innerText(), interval);
    assert(await page.locator('body.running').count());
  }
  assert.equal(await page.locator('#interval').innerText(), interval);
  assert.equal(await page.locator('.identity h1').innerText(), title);
  await page.waitForFunction(t => document.querySelector('#progress').valueAsNumber > t, start);
  assert.equal(await page.evaluate(() => window.startedClips.length), 1);
  await press('play');
  await press('studio');
  await press('pageDown');
  await press('practice');
  assert.equal(await screen(), 'feedback');
  assert.deepEqual(await page.evaluate(() => window.startedClips.at(-1)), [20, 5]);
  await press('play');
  await press('next');
  await page.locator('.feedback-copy [data-act=detail]').waitFor();
  assert.equal(await page.locator('.times').innerText(), '00:25.00 – 00:30.00');
}

async function touch(page) {
  const session = await page.context().newCDPSession(page);
  const screen = () => page.locator('body').getAttribute('data-screen');
  const bottom = () => page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  async function flick(selector, dy, expected) {
    const pt = await page.locator(selector).first().evaluate(el => {
      const r = el.getBoundingClientRect();
      return { x: r.left + 8, y: r.top + r.height / 2 };
    });
    assert(pt.y > 0 && pt.y < 780, selector + ' must be visible');
    for (let i = 0; i <= 6; i++) {
      await session.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x: pt.x, y: pt.y + dy * i / 6 }],
      });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(180);
    assert.equal(await screen(), expected, selector);
  }
  // The first swipe scrolls the long page. Only a fresh gesture at the edge may leave it.
  await flick('.identity h1', -105, 'home');
  assert(await page.evaluate(() => scrollY > 0));
  await bottom();
  await flick('.identity h1', -89, 'studio');
  await bottom();
  await flick('.digest section:last-child p', -89, 'feedback');
  await bottom();
  await flick('.feedback-plan h1', -89, 'sing');
  await flick('.lyTop b', 89, 'feedback');
  await flick('.feedback-plan h1', 89, 'studio');
  await flick('.albumtop h1', 89, 'home');
  await page.locator('.tabs [data-act=library]').tap();
  assert.equal(await screen(), 'library');
  await page.locator('.tabs [data-act=home]').tap();
  assert.equal(await screen(), 'home');
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => r.abort());
    await page.goto(url);
    await page.locator('.specs').waitFor();
    await desktop(page);
    await buttons(page);
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    phone.on('pageerror', e => errors.push(e.message));
    await phone.route(/^https?:/, r => r.abort());
    await phone.goto(url);
    await phone.locator('.specs').waitFor();
    await touch(phone);
    assert.deepEqual(errors, []);
    console.log('PASS V3 vertical wheel and touch, controls, boundaries, uninterrupted playback and selection.');
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 });
