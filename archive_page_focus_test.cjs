// Offline V3 browser regression. Run with Node, Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href;

function silentClip() {
  const bytes = 8 * 16000 * 2, wav = Buffer.alloc(bytes + 44);
  wav.write('RIFF'); wav.writeUInt32LE(bytes + 36, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(bytes, 40);
  return { name: 'silence.wav', mimeType: 'audio/wav', buffer: wav };
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.route(/^https?:/, r => r.abort());
    await page.goto(url + '#archive');
    await page.locator('.specs').waitFor();
    const press = name => page.locator('[data-act=' + name + ']:visible').first().click();
    const screen = () => page.locator('body').getAttribute('data-screen');
    const focused = selector => page.locator(selector + ':focus-visible').count();
    const enter = async selector => {
      for (let i = 0; i < 48 && !await focused(selector); i++) await page.keyboard.press('Tab');
      assert(await focused(selector), 'tab to ' + selector);
      await page.keyboard.press('Enter');
    };
    for (const mode of ['reduce', 'no-preference']) {
      await page.emulateMedia({ reducedMotion: mode });
      await enter('header [data-act=studio]');
      assert(await focused('.albumtop h1'));
      await page.keyboard.press('Tab');
      assert(await focused('.albumtop button'));
      await enter('.albumtop [data-act=sing]');
      assert(await focused('.tabs .picked'));
      await enter('.lyTop [title="退出练唱"]');
      assert(await focused('.albumtop [data-act=sing]'));
      await enter('header [data-act=home]');
      assert(await focused('header [data-act=studio]'));
      assert.equal(await page.locator('body.running').count(), 0);
      await page.keyboard.press('?');
      assert(await page.locator('#popup :focus').count());
      await page.keyboard.press('f');
      assert.equal(await screen(), 'home');
      assert(await page.locator('#popup :focus').count());
      await page.keyboard.press('Escape');
    }
    await press('studio');
    assert.equal(await page.locator('.albumtop h1:focus').count(), 0);
    await page.keyboard.press('f');
    assert(await focused('.tabs .picked'));
    // Both buttons open the studio. Returning should find the exact one
    // even though the hidden header has another action with the same name.
    await page.goto('about:blank');
    await page.goto(url + '#cover');
    await page.locator('#startImport').click();
    await page.setInputFiles('#choose', silentClip());
    await page.locator('.result-evidence button').waitFor();
    await page.locator('.result-nav [data-act=next]').click();
    const reselect = '.result-actions [data-act=studio]';
    const full = '.result-more [data-act=studio]';
    await page.locator(reselect).waitFor();
    for (const mode of ['reduce', 'no-preference']) {
      await page.emulateMedia({ reducedMotion: mode });
      for (const [source, next] of [[full, 'resultMore'], [reselect, 'resultListen']]) {
        await enter(source);
        assert(await focused('.albumtop h1'));
        await enter('.albumtop [data-act=feedback]');
        assert(await focused(source), 'return to ' + source);
        await page.keyboard.press('Tab');
        assert(await focused('[data-act=' + next + ']'));
        assert.equal(await page.locator('body.running').count(), 0);
      }
    }
    await enter(reselect);
    await page.locator('[data-boundary=start]').press('Home');
    await page.locator('.digest [data-act=detail]').waitFor();
    await enter('.albumtop [data-act=feedback]');
    assert.equal(await page.locator(reselect).count(), 0);
    assert(await focused('.feedback-page h1'), 'missing action falls back to the title');
    assert.deepEqual(errors, []);
    console.log('PASS V3 page focus, returning to the trigger, modal isolation and reduced motion.');
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 });
