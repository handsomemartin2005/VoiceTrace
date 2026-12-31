// Offline Edge test. Real recording lifecycle with a virtual silent microphone.
// Successful alignment and clipping here are UI fixtures. The real alignment
// and rejection cases are exercised separately in retry_compare_test.js.
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

function fixture(seconds) {
  const frames = Math.round(seconds * 16000), wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++)
    wav.writeInt16LE(Math.round(7000 * Math.sin(440 * Math.PI * i / 16000)), 44 + 2 * i);
  return { name:'合成测试.wav', mimeType:'audio/wav', buffer:wav };
}

async function installMocks(page) {
  await page.addInitScript(() => {
    const mic = window.testMic = { mode: "ok", calls: 0, tracks: [] };
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      async getUserMedia({ audio }) {
        mic.calls++;
        if (!audio || mic.mode === "deny") throw new DOMException("", "NotAllowedError");
        const ctx = mic.ctx ??= new AudioContext();
        await ctx.resume();
        const dest = ctx.createMediaStreamDestination();
        const tone = ctx.createOscillator(), level = ctx.createGain();
        tone.frequency.value = 220;
        level.gain.value = .24;
        tone.connect(level).connect(dest);
        tone.start(ctx.currentTime + (useCase.startsWith("intro") ? 5.25 : .05));
        tone.stop(ctx.currentTime + 9);
        const track = dest.stream.getAudioTracks()[0];
        mic.tracks.push(track);
        return dest.stream;
      }
    }});
  });
  await page.addInitScript(() => {
    window.useCase = "real";
    window.pairs = [];
    window.clips = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      clips.push(this.buffer.duration);
      return start.apply(this, args);
    };
    window.Worker = class extends Worker {
      postMessage(data, ...args) {
        if (data.retryCompare) {
          pairs.push(data.previous[0]?.t);
          if (useCase === "real") return super.postMessage(data, ...args);
          const from = data.previous[0].t, lead = useCase.startsWith("intro") ? 5.4 : .1;
          const previousStart = from + .1, previousEnd = Math.min(from + 2.1, data.previous.at(-1).t + .01);
          const reply = () => this.onmessage({ data: { out: {
            status: "ok", start: lead, end: lead === .1 ? 1.7 : 7, previousStart, previousEnd,
            matchedNotes: 8, transpose: 2, rate: useCase === "badMatch" ? 0 : 1.25,
            medianAbsCents: 12, coverage: 1,
            // A follow-up retry may select only 1.6 s from the preceding take.
            comparedSeconds: Math.min(1.4, (previousEnd - previousStart) / 1.25)
          } } });
          if (useCase === "late" || useCase === "introHold") window.releaseRetry = reply;
          else queueMicrotask(reply);
        } else if (data.ctx?.source?.startsWith("retry-")) {
          const { first, x } = data, start = first/16000, end = (first+x.length)/16000;
          const frameCount = Math.ceil(x.length/160), voicedFrames = Math.round(frameCount*.9);
          const frames = Array.from({length:frameCount}, (_, i) =>
            ({t:(first+160*i)/16000, f:i<voicedFrames ? 220 : 0, db:-20, conf:.95}));
          if (useCase === "badClip" && data.ctx.source === "retry-1") frames.pop();
          queueMicrotask(() => this.onmessage({data:{out:{
            source:data.ctx.source, mode:data.mode, start, end, frames, sampleRate:16000,
            eligibility:{target:{start,end}, referenceRanges:[{start,end}]},
            metrics:{sampleCount:x.length, frameCount, voicedFrames,
              voicedPct:Math.round(100*voicedFrames/frameCount), clipped:useCase==="clipped"}
          }}}));
        } else super.postMessage(data, ...args);
      }
    };
  });
}

// Use the actual Web Audio end events. A stopped source also fires "ended".
async function orderedReplay(page) {
  const panel = page.locator('.retry-listen');
  const both = panel.locator('[data-act=retryBoth]');
  const stop = panel.locator('[data-act=stopRetry]');
  const count = () => page.evaluate(() => clips.length);
  const reset = () => page.evaluate(() => { clips.length = 0; });
  assert.equal(await both.count(), 1, 'a matched pair can be heard with one click');
  await reset();
  for (const width of [320,390,1366]) {
    await page.setViewportSize({ width, height:width === 320 ? 568 : 768 });
    assert(await panel.evaluate(el => {
      const d = el.closest('dialog');
      return d.scrollWidth <= d.clientWidth + 1 &&
        [...el.querySelectorAll('button')].every(b => b.getBoundingClientRect().height >= 44) &&
        el.querySelector('[data-act=retryBoth]').getBoundingClientRect().bottom <= innerHeight;
    }));
  }
  assert.equal(await count(), 0, 'opening the comparison must stay silent');
  await both.focus();
  await page.keyboard.press('Enter');
  await panel.locator('[data-replay="0"].is-playing').waitFor();
  await page.waitForFunction(() => {
    const n = document.querySelector('.retry-listen .is-playing');
    const v = Number(n?.style.getPropertyValue('--played'));
    return v > 0 && v < 1;
  });
  assert(await stop.evaluate(n => n === document.activeElement));
  await panel.locator('[data-replay="1"].is-playing').waitFor();
  await both.waitFor();
  assert.deepEqual(await page.evaluate(() => clips), [2,1.6]);
  assert.match(await panel.innerText(), /两遍都听完/);
  await reset();
  await both.click();
  await stop.click();
  await page.waitForTimeout(120);
  assert.deepEqual(await page.evaluate(() => clips), [2], 'stop may not advance to the next clip');
  await both.click();
  await panel.locator('[data-replay="1"]').click();
  await both.waitFor();
  assert.deepEqual(await page.evaluate(() => clips), [2,2,1.6], 'a manual choice wins over the pair');
  await reset();
  // Stop during the gap, before a delayed second clip can begin.
  await page.evaluate(() => {
    const panel = document.querySelector('.retry-listen');
    const observer = new MutationObserver(() => {
      if (!panel.querySelector('[role=status]').textContent.includes('接着听')) return;
      observer.disconnect();
      panel.querySelector('[data-act=stopRetry]').click();
    });
    observer.observe(panel.querySelector('[role=status]'),{ childList:true });
  });
  await both.click();
  await both.waitFor();
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => clips), [2]);
  assert.match(await panel.innerText(), /已停止/);
  await reset();
  await both.click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable:true, value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await both.waitFor();
  await page.waitForTimeout(150);
  assert.equal(await count(), 1);
  assert.equal(await panel.locator('.is-playing').count(), 0);
  await both.click();
  await page.keyboard.press('Escape');
  await page.locator('.retry-summary button').first().click();
  await both.waitFor();
  assert.equal(await count(), 2, 'closing may not leave a delayed playback behind');
  assert.equal(await panel.locator('.is-playing').count(), 0);
  await page.keyboard.press('Escape');
  await page.locator('[data-act=resultMore]').click();
  const volume = page.locator('#vol');
  await volume.evaluate(el => { el.value = '.37'; el.dispatchEvent(new Event('input', {bubbles:true})); });
  await page.locator('footer [data-act=mute]').click();
  await page.locator('[data-act=resultMore]').click();
  await page.locator('.retry-summary button').first().click();
  await reset();
  await page.setViewportSize({width:320, height:568});
  assert.match(await panel.innerText(), /声迹已静音/);
  const restore = panel.getByRole('button', {name:'恢复到 37%', exact:true});
  assert(await restore.evaluate(b => {
    const d = b.closest('dialog'), box = b.getBoundingClientRect();
    return box.height >= 44 && box.bottom <= innerHeight && d.scrollWidth <= d.clientWidth + 1;
  }));
  assert.equal(await both.count(), 0);
  await panel.locator('select').selectOption('1');
  await panel.locator('[data-replay="1"]').click();
  assert(await restore.evaluate(b => document.activeElement === b));
  assert.equal(await volume.inputValue(), '0');
  assert.equal(await count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await volume.inputValue(), '0', 'cancel keeps mute');
  await page.locator('.retry-summary button').first().click();
  await restore.press('Enter');
  assert.equal(await volume.inputValue(), '0.37');
  assert.equal(await panel.locator('select').inputValue(), '1');
  assert(await both.evaluate(b => b === document.activeElement));
  assert.equal(await count(), 0, 'restoring never plays a recording');
  // Use the restored focus, without Playwright focusing the button for us.
  await page.keyboard.press('Enter');
  await panel.locator('[data-replay="0"].is-playing').waitFor();
  await stop.waitFor();
  await stop.click();
  assert.equal(await count(), 1);
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1366, height:768});
  await page.locator('.retry-summary button').first().click();
}

async function exercise(page) {
  const at = s => page.locator(s).first();
  const click = s => at(s).click();
  const take = async kind => {
    await click('#startImport');
    await page.selectOption('#kind',kind);
    await page.setInputFiles('#choose', fixture(10));
    await at('#popup').waitFor({state:'hidden'});
    await at('#cover').waitFor({state:'hidden'});
    await at('.feedback-page').waitFor();
  };
  const retry = async (mode, start = '.retry-start, .result-retry') => {
    await page.evaluate(value => { useCase = value; window.releaseRetry = null; }, mode);
    await click(start);
    await at('#quickFinish').waitFor();
    await page.waitForTimeout(mode.startsWith('intro') ? 7500 : 2150);
    await click('#quickFinish');
    await at('#popup').waitFor({ state:'hidden' });
    await at('.retry-summary').waitFor();
    if (!['late','introHold'].includes(mode)) await at('.retry-summary button:enabled').waitFor();
    assert(await page.evaluate(() => testMic.tracks.every(t => t.readyState === 'ended')));
  };
  const home = () => click('header [data-act=cover]');
  const summary = () => at('.retry-summary').innerText();
  await take('dry');
  await click('.result-nav [data-act=next]:visible, footer [data-act=next]:visible');
  await click('.retry-start, .result-retry');
  await at('#quickFinish').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.retry-summary').count(), 0);
  await page.evaluate(() => testMic.mode = 'deny');
  await click('.retry-start, .result-retry');
  await at('#popup [data-act=quickRecord]').waitFor();
  await page.evaluate(() => testMic.mode = 'ok');
  await retry('match', '#popup [data-act=quickRecord]');
  assert.deepEqual(await page.evaluate(() => pairs), [5]);
  assert.match(await summary(), /更快.*更高/);
  assert.match(await summary(), /这段里的.*00:00\.10.*00:01\.70/);
  await at('.trace-seek').waitFor();
  const compareBand = () => at('.trace-seek').evaluate(node => {
    const band = getComputedStyle(node, '::before');
    if (band.content === 'none') return null;
    const width = node.getBoundingClientRect().width;
    return [parseFloat(band.left) / width, 1 - parseFloat(band.right) / width, band.pointerEvents];
  });
  assert.doesNotMatch(await summary(), /半音|音分/);
  for (const width of [320,390,1366]) {
    await page.setViewportSize({width, height:768});
    assert(await at('.retry-summary').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    const [left, right, pointer] = await compareBand();
    const duration = await at('.trace-seek').evaluate(el => Number(el.getAttribute('aria-valuemax')) + .01);
    assert(Math.abs(left - .1 / duration) < .001 && Math.abs(right - 1.7 / duration) < .001);
    assert.equal(pointer, 'none');
  }
  await click('.retry-locate');
  assert.match(await at('.result-source').innerText(), /00:00\.10 – 00:01\.70/);
  await at('.trace-seek').waitFor();
  assert.match(await summary(), /正在看对上的这句/);
  assert.equal(await compareBand(), null, 'exact selection needs no highlight');
  assert.deepEqual(await page.evaluate(() => pairs), [5]);
  await click('.retry-summary button');
  const dialog = at('.retry-listen');
  assert.match(await dialog.innerText(), /00:05\.10 – 00:07\.10/);
  assert.equal(await at('.retry-summary button').innerText(), '对比两遍');
  assert.equal(await at('#popup h2').innerText(), '对比两遍');
  assert.match(await dialog.innerText(), /8 个音.*上一遍.*更准/);
  assert.doesNotMatch(await dialog.innerText(), /音分|半音|中位数/);
  assert.match(await dialog.locator('.retry-goal').innerText(), /开头.*结尾/);
  await orderedReplay(page);
  await page.evaluate(() => { clips.length = 0 });
  await click('[data-replay="0"]');
  await click('[data-replay="1"]');
  assert.deepEqual(await page.evaluate(() => clips), [2, 1.6]);
  await click('[data-act=stopRetry]');
  assert.match(await dialog.innerText(), /已停止/);
  assert.equal(await dialog.locator('.is-playing').count(), 0);
  const starts = await page.evaluate(() => clips.length);
  const cue = dialog.locator('.retry-goal');
  for (const [value, feedback, listen] of [
    ['-1', /方向相反/, /两个字.*更久/], ['1', /方向一致/, /两个字.*更紧/],
    ['-2', /方向相反/, /同一个字.*更低/], ['2', /方向一致/, /同一个字.*更高/],
  ]) {
    await dialog.locator('select').selectOption(value);
    assert.match(await cue.innerText(), feedback);
    assert.match(await cue.innerText(), listen);
    assert.equal(await cue.evaluate(el => el.getAnimations({subtree:true}).length), 0);
  }
  await page.setViewportSize({width:320,height:568});
  const data = dialog.locator('summary');
  await data.press('Enter');
  await page.waitForFunction(() => {
    const values = document.querySelector('.retry-values');
    const dialog = values.closest('dialog').getBoundingClientRect();
    return values.closest('details').open && values.getBoundingClientRect().bottom <= dialog.bottom &&
      values.closest('details').getBoundingClientRect().top >= dialog.top;
  });
  assert.deepEqual(await dialog.locator('.retry-values dd').allInnerTexts(), ['125%', '+2 个半音']);
  assert.equal(await dialog.locator('.retry-values').evaluate(el => el.getAnimations().length), 0);
  assert.match(await dialog.innerText(), /100 音分等于 1 个半音/);
  assert.match(await dialog.innerText(), /整半音.*估算/);
  assert.match(await dialog.innerText(), /12 音分.*0.*个别音/);
  await data.press('Enter');
  assert(await dialog.locator('[data-act=retryBoth]').evaluate(el => {
    const box = el.closest('dialog').getBoundingClientRect(), button = el.getBoundingClientRect();
    return box.top <= button.top && button.bottom <= box.bottom;
  }));
  assert.equal(await page.evaluate(() => clips.length), starts, 'choosing a goal must stay silent');
  await page.setViewportSize({width:1366,height:768});
  await page.keyboard.press('Escape');
  await click('.retry-summary button');
  assert.equal(await dialog.locator('select').inputValue(), '2');
  await page.keyboard.press('Escape');
  await retry('real');
  assert.match(await summary(), /没能自动对上.*有高有低.*同一处/);
  assert.doesNotMatch(await summary(), /同一个字/);
  const manual = at('.retry-summary button');
  await page.setViewportSize({width:320,height:568});
  assert.equal(await manual.innerText(), '分别回听');
  assert.equal(await page.locator('.retry-locate').count(), 0);
  const plays = await page.evaluate(() => clips.length);
  await manual.press('Enter');
  assert.equal(await at('#popup h2').innerText(), '分别回听');
  assert.match(await dialog.innerText(), /结尾.*哪一遍/);
  assert.doesNotMatch(await dialog.innerText(), /更快|更慢|更高|更低|音分|半音/);
  assert.equal(await dialog.locator('select, details, [data-act=retryBoth]').count(), 0);
  assert.equal(await dialog.locator('[data-replay]').count(), 2);
  assert(await dialog.evaluate(el => {
    const d = el.closest('dialog');
    return d.scrollWidth <= d.clientWidth + 1 &&
      [...el.querySelectorAll('[data-replay]')].every(b =>
        b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().bottom <= innerHeight);
  }));
  assert.equal(await page.evaluate(() => clips.length), plays, 'opening manual replay stays silent');
  for (const i of [0, 1]) {
    await dialog.locator('[data-replay="' + i + '"]').press('Enter');
    await dialog.locator('[data-act=stopRetry]').click();
    assert.equal(await page.evaluate(() => clips.length), plays + i + 1);
  }
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1366,height:768});
  await retry('clipped');
  assert.match(await summary(), /失真.*分别回听/s);
  await retry('late');
  await page.waitForFunction(() => !!window.releaseRetry);
  await home();
  await take('mix');
  await page.evaluate(() => releaseRetry());
  assert.equal(await page.locator('.retry-summary').count(), 0);
  await retry('match');
  assert.match(await summary(), /伴奏.*分别回听/s);
  await click('[data-act=resultMore]');
  await at('#vol').evaluate(el => { el.value = '0'; el.dispatchEvent(new Event('input', {bubbles:true})); });
  await click('[data-act=resultMore]');
  await click('.retry-summary button');
  const previousCount = await page.evaluate(() => clips.length);
  await dialog.getByRole('button', {name: '恢复到 37%'}).press('Enter');
  assert.equal(await at('#vol').inputValue(), '0.37');
  assert.equal(await page.evaluate(() => clips.length), previousCount);
  assert(await dialog.locator('[data-replay="0"]').evaluate(b => b === document.activeElement));
  assert.equal(await dialog.locator('[data-act=retryBoth]').count(),0);
  assert.equal(await dialog.locator('[data-replay]').count(),2);
  assert.equal(await dialog.locator('select, details, .retry-goal').count(),0);
  await click('[data-replay="1"]');
  await click('[data-act=stopRetry]');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => pairs.length), 4);
  await home();
  await take('dry');
  const clock = () => at('.result-source .times').innerText();
  const match = '00:05.40 – 00:07.00', intro = '00:00.00 – 00:05.00';
  await retry('intro');
  assert.equal(await clock(), match, 'untouched silent opening follows the comparison');
  await at('.result-evidence button').waitFor();
  assert.doesNotMatch(await at('.result-top h1').innerText(), /听不清/);
  assert.match(await summary(), /正在看.*对上/);
  assert.equal(await page.locator('body.running').count(), 0);
  await click('.retry-locate');
  assert.equal(await clock(), intro, 'undo automatic navigation');
  assert.match(await summary(), /另一段/);
  await click('.retry-locate');
  assert.equal(await clock(), match);
  await at('.result-retry').waitFor();
  await retry('introHold');
  await page.waitForFunction(() => !!window.releaseRetry);
  await at('.result-top h1').click();
  await page.evaluate(() => releaseRetry());
  await at('.retry-locate').waitFor();
  assert.equal(await clock(), intro, 'earlier interaction takes priority over a delayed match');
  await click('.retry-locate');
  assert.equal(await clock(), match);

  // Fail first during alignment, then during the second clip's independent
  // recheck. Keep both original recordings and ignore the retired worker.
  await home();
  await take('dry');
  await click('.result-nav [data-act=next]');
  await retry('badMatch');
  await page.setViewportSize({width:320, height:568});
  const again = at('.retry-again'), source = await clock();
  const baseline = await page.evaluate(() => [testMic.calls, clips.length]);
  assert.match(await summary(), /没能完成对比.*分别回听/s);
  assert.doesNotMatch(await summary(), /更快|更慢|更高|更低|接近/);
  assert(await again.evaluate(b => b.getBoundingClientRect().height >= 44 &&
    b.parentElement.scrollWidth <= b.parentElement.clientWidth + 1));
  await click('.retry-summary button');
  assert.equal(await dialog.locator('[data-replay]').count(), 2);
  assert.equal(await dialog.locator('[data-act=retryBoth]').count(), 0);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { useCase = 'badClip'; });
  await again.press('Enter');
  await again.waitFor();
  assert.match(await summary(), /没能完成对比/);
  await page.evaluate(() => { useCase = 'late'; });
  await again.press('Enter');
  await page.waitForFunction(() => !!window.releaseRetry);
  assert.equal(await again.count(), 0);
  assert(await at('.retry-summary button').isDisabled());
  await page.evaluate(() => releaseRetry());
  await at('.retry-summary.matched').waitFor();
  assert.match(await summary(), /更快.*更高/);
  assert.equal(await clock(), source);
  assert.deepEqual(await page.evaluate(() => pairs.slice(-3)), [5,5,5]);
  assert.deepEqual(await page.evaluate(() => [testMic.calls, clips.length]), baseline);
  assert(await at('.retry-summary button').evaluate(b => b === document.activeElement));
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio']
  });
  try {
    const page = await browser.newPage({ viewport: {width:1366,height:768}, reducedMotion:'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.route(/^https?:/, r => r.abort());
    await installMocks(page);
    await page.goto(pathToFileURL(__dirname + '/index.html').href);
    await exercise(page);
    assert.deepEqual(errors, []);
    console.log('PASS retry pairing, playback, goals, selection clocks, late starts, clipping and stale results');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1 });
