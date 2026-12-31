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
    page.setDefaultTimeout(20000);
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
    await page.addInitScript(() => {
      window.checked = [];
      Object.defineProperty(navigator, 'mediaDevices', {value:{
        async getUserMedia() {
          window.micCalls = (window.micCalls || 0) + 1;
          const context = new AudioContext();
          await context.resume();
          const input = context.createConstantSource(), dest = context.createMediaStreamDestination();
          input.offset.value = 0;
          input.connect(dest);
          input.start();
          window.micTrack = dest.stream.getAudioTracks()[0];
          return dest.stream;
        },
      }});
      const dispatch = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (input, ...other) {
        if (input.recheck && input.ctx.source.startsWith('take-'))
          this.addEventListener('message', ({data}) => {
            if (data.out) checked.push(data.out.metrics.clipped);
          });
        return dispatch.call(this,input,...other);
      };
    });
    async function take(mode, length = 4) {
      await page.goto('about:blank');
      await go('#cover');
      await hit('#cover #startImport');
      await el('#kind').selectOption(mode === 'mix' ? 'mix' : 'dry');
      const sample = clip('test',length,mode);
      // Even a matching file name must not turn a file into a microphone take.
      if (mode === 'silent') sample.name = '清唱录音 1';
      await page.setInputFiles('#choose', sample);
      await el('.result-evidence button').waitFor();
    }
    const summary = () => el('.result-top').innerText();
    const main = el('.result-actions .solid');
    const calls = () => page.evaluate(() => window.micCalls || 0);
    const cancelChange = async () => {
      const original = await el('.result-source').innerText();
      await main.press('Enter');
      const picked = el('#importTarget input:checked');
      await el('#kind').waitFor();
      assert.equal(await picked.getAttribute('value'), 'feedback');
      await el('#importTarget input[value=home]').check();
      assert.equal(await picked.getAttribute('value'), 'home');
      await page.keyboard.press('Escape');
      await el('#popup').waitFor({state:'hidden'});
      assert.equal(await calls(), 0);
      assert.equal(await el('.result-source').innerText(), original);
    };
    await take('clipped');
    assert.equal(await page.evaluate(() => checked.at(-1)), true);
    assert.match(await summary(), /太响|失真/);
    assert.doesNotMatch(await summary(), /直接跟练|麦克风/);
    assert.match(await summary(), /文件/);
    assert.equal(await main.innerText(), '换一段录音');
    await cancelChange();
    await hit('[data-act=resultListen]');
    await el('body.running').waitFor();
    await hit('[data-act=resultListen]');
    await hit('.result-more [data-act=studio]');
    await el('.digest h2').filter({hasText:/太响|失真/}).waitFor();
    await take('mix');
    assert.match(await summary(), /伴奏/);
    assert.doesNotMatch(await summary(), /直接跟练/);
    await take('tone');
    assert.equal(await page.evaluate(() => checked.at(-1)), false);
    assert.match(await summary(), /直接跟练/);
    await take('silent', 8);
    await hit('.result-actions [data-act=next]');
    await el('.result-evidence button').waitFor();
    assert.match(await el('.result-source').innerText(), /00:05/);
    await take('silent');
    assert.match(await summary(), /人声/);
    assert.match(await summary(), /文件/);
    assert.doesNotMatch(await summary(), /麦克风/);
    assert.equal(await main.innerText(), '换一段录音');
    assert.equal(await el('.result-actions [data-act=studio]').count(),0);
    for (const width of [320,390,768,1366]) {
      await page.setViewportSize({width,height:660});
      assert(await el('.result-card').evaluate(n => n.scrollWidth <= n.clientWidth + 1));
    }
    await page.setViewportSize({width:320,height:568});
    await cancelChange();
    const fileName = await el('.result-source > :first-child').innerText();
    await el('.result-actions [data-act=quickRecord]').press('Enter');
    await el('.quickCapture').waitFor();
    assert.doesNotMatch(await el('#popup').innerText(), /刚才这句|比较变化/);
    await el('.quickCapture time').filter({hasText:/00:0[2-9]/}).waitFor();
    await hit('#quickFinish');
    await el('#popup').waitFor({state:'hidden'});
    await el('.result-evidence button').waitFor();
    assert.equal(await calls(), 1);
    assert(await page.evaluate(() => micTrack.readyState === 'ended'));
    assert.equal(await el('.result-source > :first-child').innerText(), fileName);
    assert.match(await summary(), /麦克风/);
    assert.equal(await main.innerText(), '重新录音');
    await main.press('Enter');
    await el('#quickFinish').waitFor();
    assert.equal(await calls(), 2);
    await page.keyboard.press('Escape');
    await el('#popup').waitFor({state:'hidden'});
    await take('tone', .62);
    assert.match(await summary(), /不足一秒/);
    await el('.result-actions').getByRole('button', {name:'换一段录音'}).press('Enter');
    await el('#kind').waitFor();
    assert.equal(await el('#importTarget input:checked').getAttribute('value'), 'feedback');
    assert.equal(await calls(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS real worker evidence for clipping, accompaniment, silence, an ordinary take and a short clip');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
