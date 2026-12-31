// Real selection output. Alter one field at a time at the worker boundary.
'use strict';
const assert = require('node:assert/strict');
const { fixture } = require('./archive_eligibility_test');
const { ui, jobs, select, exported } = fixture();
const good = select(() => 440);
const issue = { kind:'drift', start:1.25, end:1.8, title:'别段的提示', evidence:'旧依据' };
const wrong = { ...good, guidance:{ issues:[issue] } };
const send = (job, out) => job.onmessage({data:{out}});
const corrupt = change => {
  const frames = good.frames.map(frame => ({...frame}));
  change(frames);
  return { frames };
};
for (const defect of [
  { source:'take-12' }, { mode:'mix' }, { start:.1 }, { end:4.9999375 },
  { eligibility:null }, { eligibility:{referenceRanges:{}} }, { frames:null },
  { metrics:{} }, { guidance:null }, { highs:[null] }, { limitations:null },
  corrupt(f => { f.length = 1; }),
  corrupt(f => { delete f[12]; }),
  corrupt(f => { f[5].t = f[4].t; }),
  corrupt(f => { f[4].t += 1 / 16000; }),
  corrupt(f => { f[8].db = NaN; }),
  corrupt(f => { f[3].f = -10; }),
  { metrics:{...good.metrics, sampleCount:79999} },
  { metrics:{...good.metrics, frameCount:499} },
  { metrics:{...good.metrics, voicedPct:101} },
  { metrics:{...good.metrics, voicedPct:-1} },
  { guidance:{issues:[null]} }, { guidance:{issues:[{...issue,start:-1}]} },
]) {
  let accepted = 0;
  ui.check(() => accepted++);
  const job = jobs.at(-1);
  job.onmessage({ data:{ p:.5 } });
  assert.equal(ui.report,null);
  send(job, { ...wrong, ...defect });
  assert.equal(accepted,0,Object.keys(defect).join(', '));
  assert.equal(ui.report.title,'未能分析');
  assert.doesNotMatch(exported(),/别段的提示|旧依据/);
  const failure = ui.report;
  send(job, good);
  assert.equal(ui.report,failure);
}
for (const invalid of [null,{}, {p:NaN}, {error:'failure'}]) {
  ui.check();
  jobs.at(-1).onmessage({data:invalid});
  assert.equal(ui.report.title,'未能分析');
}
ui.check();
jobs.at(-1).onmessageerror();
assert.equal(ui.report.title,'未能分析');
const take = ui.track;
let accepted = 0;
ui.check(() => accepted++);
ui.track = { ...take };
send(jobs.at(-1), good);
assert.equal(accepted,0);
ui.track = take;
ui.check(() => accepted++);
const retired = jobs.at(-1);
ui.check(() => accepted++);
const current = jobs.at(-1);
retired.onerror();
send(retired,wrong);
assert.equal(ui.report,null);
send(current,good);
const result=ui.report;
assert.equal(accepted,1);
assert.equal(result.title,good.highs[0].mix.result);
send(current,wrong);
current.onerror();
assert.equal(ui.report,result);
assert.equal(accepted,1);
ui.track.mode = 'mix';
assert.equal(select(() => 220).mode,'mix');
assert.notEqual(ui.report.title,'未能分析');
for (const samples of [16000, 16001, 16159, 16160, 79999, 80000, 80001]) {
  ui.a = 3 / 16000;
  const silent = select(() => 0, samples + 3);
  assert.equal(silent.frames.length, Math.ceil(samples / 160));
  assert.equal(silent.metrics.sampleCount, samples);
  assert(ui.report.unavailable && !ui.report.failed, 'valid silence at a nonzero sample origin');
}
console.log('PASS selection source, sample alignment, mode, invalid frames, silence, retirement and recovery.');
