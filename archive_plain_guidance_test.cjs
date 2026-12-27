// Offline browser regression, no microphone or external requests.
// Run node archive_plain_guidance_test.cjs with Playwright and Edge.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function sample(seconds) {
  const frames = Math.round(seconds * 16000), wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  const change = require('./probes.cjs').note('change', 392);
  for (let i = 0; i < Math.min(change.length, frames); ++i) {
    wav.writeInt16LE(Math.round(30000 * change[i]), 44 + i * 2);
  }
  return { name: '合成测试.wav', mimeType: 'audio/wav', buffer: wav };
}

const jargon = /谐波|频谱|音分|中位数|H1|dB|Hz/;
function checkReports() {
  const { ui, jobs, nodes, select, exported } = require('./archive_eligibility_test').fixture();
  const out = select(() => 440);
  for (const kind of ['sync','tune','pitch','timing','drift','power','air','accent','transition','breath','pressed']) {
    const issue = { kind, start: 1.1, end: 1.5, title: '原始标题', evidence: '原始证据 11 dB', advice: '原始练习' };
    ui.check();
    jobs.at(-1).onmessage({ data: { out: { ...out, guidance: { issues: [issue] } } } });
    const view = ui.practiceView(ui.report);
    for (const phrase of [view.issue, view.why, view.how]) {
      assert(phrase.length > 4);
      assert.doesNotMatch(phrase, /原始|undefined/);
      assert.doesNotMatch(phrase, jargon);
    }
    assert.equal(ui.report.why, issue.evidence);
    for (const s of [issue.title, issue.evidence, issue.advice]) assert(exported().includes(s));
    assert.match(nodes['.digest'].innerHTML, /1\.1</); // event, not the 0.8 s playback lead-in
    assert.deepEqual([...ui.report.spot], [.8, 1.8]);
  }
  ui.check();
  jobs.at(-1).onerror();
  assert.match(nodes['.digest'].innerHTML, /没能分析/);
  assert.doesNotMatch(nodes['.digest'].innerHTML, /下一遍|practice/);
}

(async () => {
  checkReports();
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'],
  });
  try {
    const p = await browser.newPage({ viewport: {width:1366, height:768}, reducedMotion:'reduce' });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(10000);
    await p.route(/^https?:/, route => route.abort());
    await p.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    const digest = p.locator('.digest');
    const press = key => digest.locator('[data-act=' + key + ']').click();
    const take = async seconds => {
      await p.locator('header [data-act=import]').click();
      await p.selectOption('#kind', 'dry');
      await p.setInputFiles('#choose', sample(seconds));
      await p.locator('#popup').waitFor({state:'hidden'});
      if (!await digest.count()) await p.locator('header [data-act=studio]').click();
      await digest.locator('[data-act=detail]').waitFor();
    };
    await take(5);
    assert.match(await digest.innerText(), /变了吗/);
    assert.match(await digest.innerText(), /唱成“啊”/);
    assert.doesNotMatch(await digest.innerText(), jargon);
    for (const [width, height] of [[1366,768],[390,844],[320,568],[844,390]]) {
      await p.setViewportSize({ width, height });
      assert(await digest.evaluate(d => [d, ...d.querySelectorAll('button')].every(
        e => e.scrollWidth <= e.clientWidth + 1)), 'overflow ' + width);
      if (height >= 768) assert(await digest.locator('[data-act=spot]').evaluate(btn =>
        btn.getBoundingClientRect().bottom <= document.querySelector('footer').getBoundingClientRect().top));
    }
    await p.setViewportSize({width:1366, height:768});
    await press('spot');
    await press('detail');
    assert.match(await p.locator('#popup').textContent(), /谐波|频谱/);
    await p.keyboard.press('Escape');
    await take(.45);
    assert.match(await digest.innerText(), /换一段录音/);
    assert.equal(await digest.locator('[data-act=sentence]').count(), 0);
    await press('import');
    await p.locator('#kind').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS plain guidance, original evidence, short take, failure and layouts');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1 });
