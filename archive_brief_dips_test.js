// Synthetic transition tests. These are display checks, not voice accuracy data.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const { extract } = require('./dsp');
const src = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const code = src.slice(src.indexOf('function practiceTrace('), src.indexOf('// One cursor per mounted')) +
  src.slice(src.indexOf('function tracePoints('), src.indexOf('let lastTrace;'));
const view = {a:0, b:2, version:1, track:{mode:'dry'}, devicePixelRatio:1, tm:String,
  midi:f => 69 + 12 * Math.log2(f / 440), bindTrace:(_, points) => { view.points = points; }};
vm.runInNewContext(code, view);
const host = {querySelector:() => ({})};
const hz = n => 440 * 2 ** ((n - 69) / 12);
const sequence = notes => notes.map((n, i) => ({ t:i / 100, n }));
const flat = (n, count = 6) => Array(count).fill(n);
const count = ns => view.briefPitchDips(sequence(ns)).length;
assert.equal(count([...flat(64),51,...flat(70)]), 1);
assert.equal(count([...flat(64),51,50,...flat(70)]), 1);
assert.equal(count([...flat(64),51,...flat(70),50,...flat(64)]), 2);
for (const ns of [
  [...flat(64),51,50,51,...flat(70)], // even a third frame remains on the curve
  [...flat(64),...flat(52)], [...flat(52),...flat(64)], // octave changes
  [...flat(64),53,...flat(70)], [...flat(64),51,...flat(62)],
  [...flat(64),null,51,...flat(70)], [...flat(64),51,null,...flat(70)],
  [...flat(64),64.5,63.8,64.2,...flat(64)],
  [...flat(64),80,...flat(66)], // never suppress a high
  [...flat(64,3),51,...flat(70)], [...flat(64),51,...flat(70,3)],
  [51,...flat(64)], [...flat(64),51], [null,null,51,64],
  [...flat(64),61,58,55,52,49,52,55,58,61,...flat(64)],
  [...flat(64),62,48,...flat(70)], [...flat(64),48,65,...flat(70)],
]) assert.equal(count(ns), 0, ns.join(','));
const gap = sequence([...flat(64),51,...flat(70)]);
for (const p of gap.slice(7)) p.t += .01;
assert.equal(view.briefPitchDips(gap).length, 0);
const draw = (frames, raw=false) => {
  view.practiceTrace({frames}, host, raw);
  return host.innerHTML;
};
const steady = sequence([...flat(64),...flat(52),...flat(64)])
  .map(({t,n}) => ({t, f:hz(n), conf:1}));
assert(!draw(steady).includes('trace-dips'));
assert.equal(view.points[6].n, 52);

// Two flat tones with an abrupt change, sampled at ten different offsets
// inside a single 10 ms step. Their only input frequencies are 329.63 and 466.16 Hz.
let marked = 0;
for (let offset = 0; offset < 10; offset++) {
  const x = new Float32Array(24000), lead = .32 + offset / 1000;
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / 16000 - lead;
    if (t < 0 || t >= .84) continue;
    const dt = t % .42;
    x[i] = .2 * Math.sin(phase) * Math.max(0, Math.min(1, dt / .008, (.419 - dt) / .018));
    phase += 2 * Math.PI * hz(t < .42 ? 64 : 70) / 16000;
  }
  const frames = extract(x,16000,'dry');
  const original = JSON.stringify(frames);
  const plain = draw(frames);
  const lows = frames.filter(q => q.f > 45 && q.f < hz(52) && q.conf >= .35);
  if (lows.length) {
    marked++;
    assert(plain.includes('trace-dips'));
    assert.equal(plain.match(/<path d="([^"]+)/)[1].match(/M/g).length, 2);
    for (const v of lows) assert.equal(view.points.find(p => p.t === v.t).n, null);
  }
  draw(frames, true);
  for (const v of lows)
    assert.equal(view.points.find(p => p.t === v.t).n, view.midi(v.f));
  view.track.mode = 'mix';
  assert(!draw(frames).includes('trace-dips'));
  view.track.mode = 'dry';
  assert.equal(JSON.stringify(frames), original);
}
console.log('PASS brief pitch dips, original cursor, real lows, steps, gaps, slides and mix. Detected transitions:', marked);
