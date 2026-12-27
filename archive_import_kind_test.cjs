// Offline regression using Playwright and a Chromium browser.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'], chromiumSandbox: process.platform === 'win32',
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push('unexpected network request'); return r.abort(); });
    const go = hash => page.goto(pathToFileURL(__dirname + '/index.html').href + hash);
    const el = s => page.locator(s);
    const hit = s => el(s).click();
    function clip(name,seconds,mode='sweep'){
     const rate=16000,N=Math.round(rate*seconds),wav=Buffer.alloc(44+2*N);
     wav.write('RIFF');wav.writeUInt32LE(36+2*N,4); wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(2*rate,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2*N,40);
     for(let i=0;i<N;i++){
      const t=i/rate, f=mode==='tone'||mode==='clipped'?223*t:200*t+4*t*t;
      const val=mode==='silent'?0:(mode==='clipped'?1.48:.32)*Math.sin(2*Math.PI*f);
      wav.writeInt16LE(Math.round(32767*Math.min(1,Math.max(-1,val))),44+i*2);
     }
     return {name:name+'.wav',mimeType:'audio/wav',buffer:wav};
    }
    // Hold decoding so the state during import is deterministic.
    await page.addInitScript(() => {
      const decode = BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData = async function (...args) {
        await new Promise(resolve => { window.release = resolve; });
        return decode.apply(this, args);
      };
    });
    await go('#cover');
    await hit('#cover #startImport');
    const kind = el('#kind'), busy = el('#importProgress');
    assert.equal(await kind.inputValue(), 'dry');
    assert.match(await kind.innerText(), /人声/);
    await kind.selectOption('mix');
    assert.match(await el('#popup').innerText(), /伴奏/);
    const begin = async file => {
      await page.evaluate(() => { window.release = null; });
      await page.setInputFiles('#choose', file);
      await page.waitForFunction(() => !!window.release);
      assert(await kind.isDisabled());
      assert(await busy.isVisible());
      assert.equal(await busy.getAttribute('value'), '0');
      assert(await el('#cancelImport').isVisible());
    };
    await begin({name:'bad.wav', mimeType:'audio/wav', buffer:Buffer.from('not audio')});
    await page.evaluate(() => release());
    await el('#upload').getByText(/无法打开/).waitFor();
    assert(await kind.isEnabled());
    assert(await busy.isHidden());
    await kind.selectOption('dry');
    await begin(clip('cancel', 2));
    await hit('#cancelImport');
    await el('#popup').waitFor({state:'hidden'});
    await hit('#cover #startImport');
    await page.evaluate(() => release());
    assert(await kind.isEnabled());
    await kind.selectOption('mix');
    for (const [width,height] of [[320,568],[390,844],[1366,768]]) {
      await page.setViewportSize({width,height});
      assert(await el('#popup').evaluate(d => d.scrollWidth <= d.clientWidth));
    }
    await begin(clip('mix', 3));
    assert.equal(await kind.inputValue(), 'mix');
    await page.evaluate(() => release());
    await el('.result-evidence button').waitFor();
    assert.match(await el('.result-source').innerText(), /mix\.wav/);
    assert.match(await el('.result-legend').innerText(), /伴奏/);
    assert.deepEqual(errors, []);
    console.log('PASS import mode, decoder failure, cancellation, late completion, mixed input and narrow layouts');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
