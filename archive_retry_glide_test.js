'use strict';
// Synthetic oscillators only. Run the real extractor, alignment and both
// section rechecks, then inspect what the feedback page may safely say.
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const { extract } = require('./dsp');
const ui = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const script = fs.readFileSync(__dirname + '/index.html', 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
let reply, matched, checks;
const worker = vm.createContext({ self: {}, postMessage(data) {
  assert(!data.error, data.error);
  if (data.out) reply = data.out;
} });
vm.runInContext(script, worker);
const scope = {
  clamp: (n, lo, hi) => Math.max(lo, Math.min(n, hi)), setTimeout() {}, clearTimeout() {},
  makeWorker: () => ({ terminate() {}, postMessage(data) {
    reply = null;
    worker.self.onmessage({ data });
    assert(reply);
    if (data.retryCompare) matched = { ...reply };
    else checks++;
    this.onmessage({data:{out:reply}});
  } }),
};
vm.createContext(scope);
const checksAt = ui.includes('function validRetryMatch(') ? 'function validRetryMatch(' : 'function compareRetryClips(';
vm.runInContext(ui.slice(ui.indexOf('function retrySlice('), ui.indexOf('function retryDialog(')) +
  ui.slice(ui.indexOf(checksAt), ui.indexOf('function showRetry(')), scope);

function sound(span, lead = 0, gain = .23, gap = false) {
  const frames = 51200, delay = Math.round(16000 * lead);
  const x = new Float32Array(delay + frames), k = span * Math.log(2) / (12 * 3.2);
  for (let i = 0; i < frames; i++) {
    if (gap && i >= 24000 && i < 26080) continue;
    const phase = 2 * Math.PI * 220 * Math.expm1(k * i / 16000) / k;
    x[i + delay] = gain * Math.sin(phase) * Math.min(1, i / 160, (frames - 1 - i) / 160);
  }
  return x;
}
function phrase(style) {
  const notes = [0, 4, 2, 7, 3, 9, 6, 2], x = new Float32Array(51200);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const j = Math.floor(i / 6400), l = i % 6400;
    let note = notes[j];
    if (style === 'steps') note = j * 1.5;
    if (style === 'vibrato') note += .17 * Math.sin(2 * Math.PI * 5 * i / 16000);
    if (style === 'scoop' && i < 1760) note -= 4 * (1 - i / 1760);
    if (style === 'legato' && j && l < 1600) note += (notes[j - 1] - note) * (1 - l / 1600);
    phase += 2 * Math.PI * 220 * 2 ** (note / 12) / 16000;
    if (style !== 'rests' || l < 5600) x[i] = .2 * Math.sin(phase);
  }
  return x;
}
function compare(a, b, expected) {
  const clip = x => scope.retrySlice({mode:'dry', x, frames:extract(x, 16000, 'dry')}, 0, x.length / 16000);
  let out;
  checks = 0;
  const before = a.slice(), after = b.slice();
  scope.compareRetryClips(clip(a), clip(b), r => { out = r; });
  assert.deepEqual(a, before);
  assert.deepEqual(b, after);
  assert.equal(matched.status, 'ok', expected);
  assert.equal(checks, 2);
  assert.deepEqual({ ...out.match }, matched);
  assert.deepEqual([out.before.first, out.before.last, out.after.first, out.after.last],
    [matched.previousStart, matched.previousEnd, matched.start, matched.end].map(t => Math.round(16000 * t)));
  if (expected) {
    assert.equal(out.slide, expected);
    assert.match(out.message, expected > 0 ? /往上滑/ : /往下滑/);
    assert.doesNotMatch(out.message, /更快|更慢|整体|个音|接近/);
  } else {
    assert(!out.slide);
    assert.equal(out.message, scope.retryChange(out.match));
  }
  return matched.rate;
}
assert(Math.round(100 * compare(sound(12), sound(10), 1)) === 84);
assert(Math.round(100 * compare(sound(12), sound(14), 1)) === 117);
compare(sound(12), sound(12), 1);
compare(sound(-12), sound(-10), -1);
compare(sound(-12), sound(-14), -1);
compare(sound(12, .7, .19), sound(14, 1.9, .07), 1);
for (const style of ['jumps', 'steps', 'rests', 'vibrato', 'scoop', 'legato']) {
  const x = phrase(style);
  compare(x, x.slice(), 0);
}
compare(sound(12, 0, .23, true), sound(12, 0, .23, true), 0);
compare(sound(12), sound(12, 0, .23, true), 0);
compare(sound(12, 0, .23, true), sound(12), 0);
compare(sound(12), phrase('steps'), 0);
console.log('PASS continuous pitch motion, matched slices and distinct-note controls');
