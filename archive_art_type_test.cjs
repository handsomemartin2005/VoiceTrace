// Optional offline test with Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

// getComputedStyle alone cannot tell whether an offline font actually has a glyph.
async function checkGlyphs(page, go) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  async function fonts(selector) {
    await page.locator(selector).first().waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    const {root} = await cdp.send('DOM.getDocument');
    const {nodeId} = await cdp.send('DOM.querySelector', {nodeId:root.nodeId, selector});
    return (await cdp.send('CSS.getPlatformFontsForNode', {nodeId})).fonts;
  }
  async function check(selector, name = 'VT Brush', min = 1) {
    const faces = await fonts(selector);
    // One name can span several independently decoded Unicode ranges.
    const used = faces.filter(f => f.isCustomFont && f.familyName === name)
      .reduce((sum, f) => sum + f.glyphCount, 0);
    assert(used >= min, selector + ' ' + JSON.stringify(faces));
  }

  // Canvas has no DOM text nodes. Check the real drawing call, then use
  // that very same font shorthand on a DOM probe for platform glyph lookup.
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText;
    window.axisFace = '';
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (document.fonts.status === 'loaded' && /^\d+:\d+/.test(value) &&
          (this.canvas.id === 'plot' || this.canvas.closest('.chart'))) window.axisFace = this.font;
      return draw.call(this, value, ...args);
    };
  });
  async function chart() {
    await page.waitForFunction(() => window.axisFace, null, {timeout:45000});
    await page.evaluate(() => {
      const span = document.createElement('span');
      span.id = 'axisProbe';
      span.style.font = window.axisFace;
      span.style.position = 'fixed';
      span.style.top = '0';
      span.textContent = '声迹G4 01:23';
      document.body.append(span);
    });
    await check('#axisProbe', 'VT Pen', 8);
    await check('#axisProbe', 'VT Brush', 2);
    await page.locator('#axisProbe').evaluate(n => n.remove());
  }

  await page.setViewportSize({width:1366, height:768});
  await page.goto('about:blank');
  await go('#cover');
  await check('.startIntro h1', 'VT Brush', 6);
  await check('#startRecord', 'VT Brush', 5);
  await page.locator('#enterArchive').click();
  await check('.identity h1');
  await check('.mast strong', 'VT Brush', 2);
  await check('#now', 'VT Pen', 5);
  await page.goto('about:blank');
  await go('#library');
  await check('.library h1');
  await check('.library .text b');
  await page.goto('about:blank');
  await go('#studio');
  await chart();
  await check('.tools button');
  await check('.digest h2');
  await check('.ruler .times', 'VT Pen', 16);
  const title = page.locator('.albumtop h1');
  await title.evaluate(el => { el.textContent = '声迹 G4 C5 𠮷한글'; });
  await check('.albumtop h1', 'VT Brush', 2);
  await check('.albumtop h1', 'VT Pen', 4);
  assert((await fonts('.albumtop h1')).some(face => !face.isCustomFont && face.glyphCount > 0),
    'uncommon local title needs a system fallback');
  await page.locator('header [data-act=settings]').click();
  await check('#popup h2');
  await page.goto('about:blank');
  await go('#classic');
  await chart();
  await check('.brand b', 'VT Brush', 2);
  await check('#filename');
  await check('#views button');
  await check('#nav button');
  await cdp.detach();
}

(async () => {
  const browser = await chromium.launch({channel: 'msedge', args: ['--mute-audio']});
  try {
    const page = await browser.newPage({offline: true, viewport: {width: 1366, height: 768}});
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const go = hash => page.goto(pathToFileURL(__dirname + '/index.html').href + hash);
    for (const width of [1366,390,320]) {
      await page.setViewportSize({width,height:768});
      await page.goto('about:blank');
      await go('#cover');
      await page.waitForSelector('.startIntro h1');
      await page.evaluate(() => document.fonts.ready);
      const fonts = await page.evaluate(() => Array.from(document.fonts,
        f => [f.family.replaceAll('"',''), f.status]));
      for (const face of ['VT Brush','VT Pen'])
        assert(fonts.some(([name,status]) => name === face && status === 'loaded'));
      assert(await page.locator('.startIntro h1').evaluate(el =>
        getComputedStyle(el).fontFamily.includes('VT Brush') && el.scrollWidth <= el.clientWidth+1));
      await page.locator('#enterArchive').click();
      await page.locator('#cover').waitFor({state:'detached'});
      await page.waitForSelector('.identity h1');
      assert(await page.locator('.identity h1').evaluate(el =>
        getComputedStyle(el).fontFamily.includes('STXingkai')));
      assert(await page.locator('#now').evaluate(el => getComputedStyle(el).fontFamily.includes('STXingkai')));
    }
    await checkGlyphs(page, go);
    assert.deepEqual(errors, []);
    console.log('PASS', require('node:path').basename(__filename));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
