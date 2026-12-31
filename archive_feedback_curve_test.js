'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const src = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const code = src.slice(src.indexOf('function practiceTrace('), src.indexOf('// One cursor per mounted')) +
  src.slice(src.indexOf('function tracePoints('), src.indexOf('let lastTrace;'));
const host = {};
const ui = {a:0, b:5, track:{mode:'dry'}, devicePixelRatio:1, tm:String,
  midi:f=>69+12*Math.log2(f/440), bindTrace:(element, points)=>{ui.points=points;}};
vm.runInNewContext(code, ui);
function draw(frames, short=false) {
  ui.practiceTrace({frames,short}, host);
  return /<path d="([^"]*)"/.exec(host.innerHTML)?.[1] || '';
}
const hz = n => 440 * 2**(n/12);
const frames = Array.from({length:35900}, (_,i)=>({t:i/100, f:440, conf:.95}));
const line = draw(frames.slice(0,500));
assert.equal(line, Array.from({length:500}, (_,i)=>(i?'L':'M')+(2*i).toFixed(1)+' 80.0').join(''));
ui.b = 359;
// Two extrema and a break inside one column, plus two big jumps. Keep
// the actual 10 ms points separately for the interactive cursor.
frames[2].f = hz(1);
frames[4].f = hz(-1);
frames[7].conf = .1;
frames[55].f = 880;
const path = draw(frames);
assert.equal(ui.points.length, frames.length);
assert.equal(ui.points[7].n, null);
assert.equal(ui.points[55].n, 81);
assert.equal(path.match(/M/g).length, 4);
assert(path.startsWith('M0.0 138.7L0.1 128.0L0.1 149.3L0.2 138.7M0.2 '));
assert(path.match(/[ML]/g).length < 2050);
ui.devicePixelRatio = 2;
const double = draw(frames);
assert(double.length > path.length && double.match(/[ML]/g).length < 4050);
assert.equal(draw(frames.map(f=>({...f, f:0}))), '');
assert(!host.innerHTML.includes('trace-seek'));
ui.a = 358.605;
ui.b = 358.995;
ui.track.frames = frames;
const tail = draw(null, true);
assert.equal(ui.points[0].t, 358.61);
assert.equal(ui.points.at(-1).t, 358.99);
assert.equal(tail, draw(frames.slice(-40)));
console.log('PASS five second path, extrema and gaps, full seek samples, high density, silence and short tail');
