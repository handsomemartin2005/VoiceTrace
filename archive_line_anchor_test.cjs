// Optional offline browser regression. Run with Playwright and Edge: node archive_line_anchor_test.cjs
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(__dirname + '/index.html').href + '#sing';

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

async function exercise(p) {
  const pos = () => p.locator('#progress').evaluate(el => el.valueAsNumber);
  const press = key => p.locator('[data-act="' + key + '"]:visible').first().click();
  const seek = seconds => p.locator('#progress').fill(String(seconds));
  const running = () => p.locator('body.running').count();
  const line = p.locator('.lyrics .lead');
  for (const step of [1, -1]) {
    for (const input of ['button', 'key', 'drag']) {
      await p.reload();
      await seek(27);
      assert.equal(await line.getAttribute('data-line'), '5');
      if (input === 'button') await press(step > 0 ? 'next' : 'prev');
      if (input === 'key') {
        await line.focus();
        await p.keyboard.press(step > 0 ? 'ArrowRight' : 'ArrowLeft');
      }
      if (input === 'drag') {
        const { x, y } = await line.boundingBox();
        await p.mouse.move(x + 48, y + 20);
        await p.mouse.down();
        await p.mouse.move(x + 48, y + 20 - 80 * step, { steps: 7 });
        await p.mouse.up();
      }
      assert.equal(await pos(), step > 0 ? 30 : 20, input);
      assert.equal(await running(), 0);
    }
  }

  await seek(1);
  await press('prev');
  assert.equal(await line.getAttribute('data-line'), '0');
  await seek(40);
  await press('prev');
  assert.equal(await pos(), 30, 'track end belongs to the last line');
  await seek(27);
  await press('play');
  await press('next');
  assert.equal(await line.getAttribute('data-line'), '6');
  assert.equal(await running(), 1);
  await press('play');
  await press('prev');
  assert.equal(await pos(), 25);
  assert.equal(await running(), 0);

  const wav = fixture();
  await press('import');
  await p.setInputFiles('#choose', wav);
  await p.getByRole('heading', { name: wav.name }).waitFor();
  await p.locator('.tabs [data-act=sing]').click();
  await seek(7);
  await press('next');
  assert.equal(await line.getAttribute('data-line'), '1');
  assert.match(await line.textContent(), /00:05.*00:08/);
  assert((await pos()) <= 8);
  await press('prev');
  assert.equal(await pos(), 0);
  assert.equal(await running(), 0);
  console.log('PASS playhead-relative buttons, keys, drag, playback, pause and partial final line.');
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
