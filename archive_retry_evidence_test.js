'use strict';
// No microphone or GUI. Exercise the comparison boundary with corrupt replies,
// including both rechecks, the source ranges and cancellation during a timeout.
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const src = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const scope = {
  clamp: (n, lo, hi) => Math.min(hi, Math.max(lo, n)),
  makeWorker() { return { postMessage(d) { request = d; }, terminate() { closed++; } }; },
  setTimeout(fn, ms) { assert.equal(ms, 20000); timeout = fn; },
  clearTimeout() {},
};
vm.createContext(scope);
vm.runInContext(src.slice(src.indexOf('function retrySlice('), src.indexOf('function retryDialog(')) +
  src.slice(src.indexOf('function validRetryMatch('), src.indexOf('function showRetry(')), scope);
const good = {status:'ok', previousStart:2.1, previousEnd:4.1, start:.1, end:1.7,
  rate:1.25, transpose:2, matchedNotes:8, coverage:1, comparedSeconds:1.9, medianAbsCents:12};
const take = () => ({
  x:new Float32Array(160000), mode:'dry',
  frames:Array.from({length:1000}, (_, i) => ({t:i/100, f:220, db:-12})),
});
const prev = scope.retrySlice(take(), 2, 6), next = scope.retrySlice(take(), 0, 10);
let request, job, timeout, closed, results;
function begin() {
  closed = 0;
  results = [];
  const make = scope.makeWorker;
  scope.makeWorker = () => job = make();
  const stop = scope.compareRetryClips(prev, next, r => results.push(r));
  scope.makeWorker = make;
  assert.equal(request.previous[0].t, 2);
  assert.equal(request.previous.length, 400);
  assert.equal(request.current.length, 1000);
  return stop;
}
const send = out => job.onmessage({data:{out}});
function section() {
  const {x, first, ctx} = request, start = first / 16000, end = (first + x.length) / 16000;
  const frames = Array.from({length:Math.ceil(x.length/160)}, (_,i) => ({t:(first + 160*i)/16000, f:220, db:-12}));
  return {source:ctx.source, mode:'dry', start, end, sampleRate:16000, frames,
    eligibility:{target:{start,end},referenceRanges:[{start,end}]},
    metrics:{sampleCount:x.length, frameCount:frames.length, voicedFrames:frames.length, voicedPct:100, clipped:false}};
}
function failed() {
  assert.equal(results.length, 1);
  assert.equal(closed, 1);
  const r = results[0];
  assert.equal(r.match, undefined);
  assert.equal(r.retryable, true);
  assert.equal(r.before, prev);
  assert.equal(r.after, next);
  assert.doesNotMatch(r.message, /快|慢|高|低/);
  send(good);
  assert.equal(results.length, 1, 'stale result ignored');
}
for (const change of [
  {rate:0}, {rate:NaN}, {rate:2}, {transpose:null}, {transpose:1.5}, {transpose:13},
  {medianAbsCents:Infinity}, {medianAbsCents:-1}, {medianAbsCents:49},
  {matchedNotes:1}, {matchedNotes:8.2}, {matchedNotes:'8'}, {matchedNotes:401},
  {previousStart:1.9}, {previousEnd:6.01}, {end:10.01}, {start:-.01}, {start:.9},
  {start:null}, {end:NaN}, {coverage:1.01}, {coverage:.6}, {comparedSeconds:0}, {status:'unknown'},
]) {
  begin(); send({...good, ...change}); failed();
}
for (const damage of [
  o => o.frames.pop(), o => { delete o.frames[0]; }, o => o.frames[5].t += .01,
  o => o.frames[2].f = -2, o => o.metrics.sampleCount++, o => o.metrics.frameCount--,
  o => o.metrics.voicedPct = 200, o => o.metrics.voicedFrames -= 5, o => o.metrics.clipped = null,
  o => o.source = 'take-0', o => o.mode = 'mix', o => o.sampleRate = 48000,
  o => o.eligibility.target.start += .1, o => o.eligibility.referenceRanges[0].end += .1,
  o => o.eligibility.referenceRanges = Array(1), o => o.eligibility = null,
]) for (const previous of [true, false]) {
  begin(); send(good);
  if (!previous) send(section());
  const sec = section(); damage(sec); send(sec); failed();
}
for (const problem of [
  () => timeout(), () => job.onerror(), () => job.onmessageerror(),
  () => job.onmessage({data:null}), () => job.onmessage({data:{error:'failed'}}),
  () => { job.postMessage = () => { throw new Error('post'); }; send(good); },
]) { begin(); problem(); failed(); }
const cancel = begin(); cancel(); send(good); timeout(); assert.equal(results.length, 0);
for (const status of ['insufficient','ambiguous']) {
  begin(); send({status}); assert(!results[0].retryable && !results[0].match);
}
for (const reason of ['clipped','silent']) {
  begin(); send(good); const out = section();
  if (reason === 'clipped') out.metrics.clipped = true;
  else out.eligibility.referenceRanges = [];
  send(out); assert(!results[0].retryable && !results[0].match);
  assert.match(results[0].message, reason === 'clipped' ? /失真/ : /歌声/);
}
begin(); send(good); send(section()); send(section());
assert.equal(results.length, 1); assert.equal(results[0].match, good);
assert.match(results[0].message, /更快.*更高/);
assert.equal(results[0].before.first, 33600); assert.equal(results[0].after.last, 27200);
console.log('PASS retry evidence, both rechecks, invalid alignment, timeout, cancellation and recovery');
