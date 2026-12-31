'use strict';
// Exercise the same display reduction as the browser, with a single pixel
// containing a peak, a trough, a confidence gap and a five-semitone jump.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const code = src.slice(src.indexOf('function tracePoints('), src.indexOf('let lastTrace;'));
const vmBox = {midi: f => 69 + 12 * Math.log2(f / 440)};
vm.runInNewContext(code, vmBox);
const seconds = points => Array.from(points, p => p.t);
const frames = [440, 460, 456, 420, 430, 440, 0, 440, 440, 880, 880, 870]
  .map((f,i) => Object.freeze({t:i/100, f, db:-20+i, conf: i===8 ? .1 : .98}));
const small = vmBox.tracePoints(frames,true,() => 0);
assert.deepEqual(seconds(small), [0,.01,.03,.05,.07,.09,.11]);
assert.deepEqual(seconds(small.filter(p=>p.move)), [0,.07,.09]);
const full = vmBox.tracePoints(frames,true,t=>1000*t);
assert.deepEqual(seconds(full),frames.filter(f=>f.f && f.conf>=.35).map(f=>f.t));
const data = [-30,-60,-22,-1,-20,NaN,-22,-18].map((db,t)=>({db,t}));
const volume = vmBox.tracePoints(data,false,()=>1);
assert.deepEqual(seconds(volume), [0,1,3,4,6,7]);
assert.deepEqual(seconds(volume.filter(p=>p.move)),[0,6]);
const long = Array.from({length: 36000},(_,t)=>({t,f:250+Math.sin(t)*5,conf:1}));
assert(vmBox.tracePoints(long,true,t=>t/30).length<=4*1200);
assert.deepEqual(seconds(vmBox.tracePoints([],true,()=>0)),[]);
console.log('PASS chart gaps, pitch jumps, both extrema, ordered density and full zoom');

// Axis quantiles must agree exactly with the sorted definition, including
// values very near integral pitches and the 40-frame rank boundaries.
class Path {
  commands = [];
  moveTo(x, y) { this.commands.push(['M', x, y]); }
  lineTo(x, y) { this.commands.push(['L', x, y]); }
}
vmBox.Path2D = Path;
vm.runInNewContext(src.slice(src.indexOf('let lastTrace;'), src.indexOf('function drawStudioTrace(')), vmBox);
class WindowFrames extends Array {
  sort() { throw Error('sorting the whole visible window'); }
}
function checkAxis(values, pitch = true) {
  const dots = WindowFrames.from(values, (f, i) =>
    Object.freeze({ t:i / 100, f, db:-18 + Math.sin(i / 9), conf:i % 11 === 0 ? .1 : .95 }));
  const sorted = Array.from(values).filter(f => f > 50 && f < 1750).map(vmBox.midi).sort((a, b) => a - b);
  let lo = Math.floor(sorted[Math.floor(sorted.length * .025)] || 59) - 2;
  let hi = Math.ceil(sorted[Math.floor(sorted.length * .975)] || 73) + 2;
  if (hi - lo < 10) {
    lo -= Math.floor((10 - (hi - lo)) / 2);
    hi = lo + 10;
  }
  if (!pitch) [lo, hi] = [-50, 0];
  const dur = Math.max(.01, values.length / 100), x = t => 62 + t * 960 / dur;
  const args = [dots, pitch, 0, dur, x, 62, 960, 29, 250, 1.5];
  const got = vmBox.studioTrace(...args);
  const dh = (250 - 29) / (hi - lo + 1);
  assert.deepEqual([got.min, got.max, got.dh], [lo, hi, dh]);
  assert.equal(vmBox.studioTrace(...args), got, 'viewport cache');
  const points = vmBox.tracePoints(dots, pitch, t => x(t) * 1.5);
  assert.deepEqual(got.line.commands, Array.from(points, p =>
    [p.move ? 'M' : 'L', x(p.t), 29 + (hi - p.value + .5) * dh]));
}
checkAxis([]);
checkAxis([0, NaN, -1, Infinity, 50, 1750, 49.999, 1750.001]);
checkAxis([50.001, 1750, 440, 1750 - 1e-10]);
for (let note = 32; note <= 92; note++) {
  const f = 440 * 2 ** ((note - 69) / 12);
  for (const k of [1 - 1e-12, 1, 1 + 1e-12]) checkAxis([f * k, f * k]);
}
for (const n of [1,2,39,40,41,79,80,81,159,160,161,35999,36000]) {
  for (const offset of [-1,0,1]) {
    const q = Math.floor(n * .025) + offset, r = Math.floor(n * .975) + offset;
    checkAxis(Array.from({length:n}, (_, i) => i < q ? 110 : i < r ? 440 : 880));
  }
}
const pitches = Array.from({length:36000}, (_, i) => i % 23 < 5 ? 0 : 250 + Math.sin(i / 10) * 98);
checkAxis(pitches);
checkAxis(pitches, false);
console.log('PASS studio pitch ranks, scale, path, cache and loudness');
