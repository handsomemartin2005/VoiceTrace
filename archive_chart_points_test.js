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
