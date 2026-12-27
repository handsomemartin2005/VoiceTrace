// Offline browser test on a synthetic change of pitch. No microphone needed.
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

function fixture(lead, lower = 64, upper = 70) {
  const seconds = lead + .84 + .15;
  const frames = Math.round(seconds * 16000), wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  let phase = 0;
  for (let i = 0; i < frames; i++) {
    const t = i / 16000 - lead;
    if (t < 0 || t >= .84) continue;
    const pitch = t < .42 ? lower : upper, dt = t % .42;
    const gain = .2 * Math.max(0, Math.min(1, dt / .008, (.419 - dt) / .018));
    wav.writeInt16LE(Math.round(32767 * gain * Math.sin(phase)), 44 + 2 * i);
    phase += 2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12) / 16000;
  }
  return { name:'合成换音.wav', mimeType:'audio/wav', buffer:wav };
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'], chromiumSandbox: process.platform === 'win32',
  });
  try {
    const page = await browser.newPage({viewport:{width:1366,height:768}, reducedMotion:'reduce', hasTouch:true});
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push('network'); return r.abort(); });
    const el = s => page.locator(s).first(), hit = s => el(s).click();
    await page.addInitScript(() => {
      window.eventsSeen = { starts: [], jobs: 0 };
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (d, ...args) {
        eventsSeen.jobs++;
        return send.call(this, d, ...args);
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.context instanceof AudioContext) eventsSeen.starts.push([this.buffer.duration, ...args]);
        return start.apply(this,args);
      };
    });
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#cover');
    const open = async (lead, lower, upper) => {
      await hit(await el('#startImport').isVisible() ? '#startImport' : 'header [data-act=import]');
      await el('#importTarget input[value=feedback]').check();
      await page.setInputFiles('#choose',fixture(lead, lower, upper));
      await el('#popup').waitFor({state:'hidden'});
      await el('.result-plot svg path').waitFor();
      await el('.result-evidence button').waitFor();
    };
    const path = () => el('.result-plot svg path').getAttribute('d');
    const jobs = () => page.evaluate(() => eventsSeen.jobs);
    const starts = () => page.evaluate(() => eventsSeen.starts);
    const toggle = el('.trace-dip-note button'), seek = el('.trace-seek');
    const marker = () => el('.trace-dips').getAttribute('d');
    for (const lead of [.324,.320]) {
      await open(lead);
      const simple = await path(), base = await jobs(), played = (await starts()).length;
      assert.equal(simple.match(/M/g).length, 2, 'do not connect across a brief drop');
      assert.equal((await marker()).match(/M/g).length, 1, 'one timing mark per transition');
      assert.equal(await toggle.innerText(), '看原图');
      await toggle.press('Enter');
      const raw = await path();
      assert.equal(raw.match(/M/g).length, 3, 'keep original dip');
      assert.equal((await marker()).match(/M/g).length, lead === .324 ? 2 : 1);
      assert.equal(await toggle.innerText(), '看简图');
      assert(await toggle.evaluate(n => document.activeElement === n));
      const height = d => Math.abs(+d.split('M')[1].split(' ')[1].split('L')[0] -
        +d.split('M').at(-1).split(' ')[1].split('L')[0]);
      assert(height(simple) > height(raw) * 1.8);
      await toggle.press('Space');
      assert.equal(await path(), simple);
      for (const [width,height] of [[1366,768],[390,844],[320,568]]) {
        await page.setViewportSize({width,height});
        assert(await toggle.evaluate(n => {
          const area = n.parentElement;
          return area.scrollWidth <= area.clientWidth + 1 && n.getBoundingClientRect().height >= 44 &&
            document.documentElement.scrollWidth <= innerWidth;
        }));
      }
      assert.equal((await starts()).length, played, 'rendering does not play audio');
      const box = await seek.boundingBox();
      const time = .74, end = +await seek.getAttribute('aria-valuemax') + .01;
      await seek.tap({position:{x:box.width * time / end, y:box.height * .9}});
      const [,,offset,duration] = (await starts()).at(-1);
      assert(Math.abs(offset - time) < .012 && Math.abs(offset + duration - end) < .001);
      await toggle.tap();
      assert.equal(await path(), raw);
      assert.equal((await starts()).length, played + 1, 'toggling does not restart playback');
      assert.equal(await jobs(), base, 'no repeated analysis');
      await page.setViewportSize({width:1366,height:768});
    }
    await open(.32,64,64);
    assert.equal(await toggle.count(), 0);
    console.log('PASS single and double dips, raw path, keyboard, touch, time, no new playback or analysis');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
