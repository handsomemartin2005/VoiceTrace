'use strict';
// Synthetic tones, glides, vibrato, silence and a deterministic Web Audio clock. No microphone or files.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const src = readFileSync(__dirname + '/archive.js', 'utf8');
function block(from, to) {
  const start = src.indexOf(from), end = src.indexOf(to, start);
  assert(start >= 0 && end > start);
  return src.slice(start, end);
}
const hz = 16000, clip = (seconds, f = 220) => Float32Array.from(
  {length:Math.round(seconds * hz)}, (_, i) => .42 * Math.sin(2 * Math.PI * f * i / hz));
const inputs = [], ctx = {
  currentTime:0,
  createBuffer(n, count, sampleRate) {
    assert.equal(n, 1);
    assert.equal(sampleRate, hz);
    const pcm = new Float32Array(count);
    return { duration:count / hz, getChannelData() { return pcm; }, copyToChannel(x) { pcm.set(x); } };
  },
  createBufferSource() {
    return {
      playbackRate:{value:1}, connect() {}, disconnect() {}, stop() { this.stopped = true; },
      start(when, first, duration) { inputs.push(Object.assign(this, {when, first, duration})); }
    };
  },
};
let delay = false, pending, timeout;
const p = {
  Float32Array, Math, say() {},
  setTimeout(fn) { timeout = fn; }, clearTimeout() { timeout = null; },
  makeWorker(code) {
    const worker = {
      terminate() { this.stopped = true; },
      postMessage(input) {
        const context = {Float32Array, Math, postMessage:data => worker.onmessage({data})};
        runInNewContext(code, context);
        if (delay) pending = {worker, deliver:() => context.onmessage({data:input})};
        else context.onmessage({data:input});
      }
    };
    return worker;
  },
  ctx, playing:false, paused:false, rate:1, pos:0, loop:false, page:'home', $:() => ({}),
  gain:{}, source:null, raf:null, geo:null, trackHistory:[], track:{}, until:0, temporaryRate:false,
  sync() {}, update() {}, engine() {}, requestAnimationFrame() {}, cancelAnimationFrame() {},
};
runInNewContext(block('let rounds = null;', 'function update()') +
  block('function stop()', 'function span()'), p);
function load(pcm) {
  p.stop();
  p.track = {x:pcm, len:pcm.length / hz};
  p.a = 0;
  p.b = p.track.len;
}
const last = () => inputs.at(-1);
function measured(pcm) {
  const crossings = [];
  for (let i = 1600; i < pcm.length - 1600; i++) {
    if (pcm[i - 1] < 0 && pcm[i] >= 0) crossings.push(i);
  }
  return (crossings.length - 1) * hz / (crossings.at(-1) - crossings[0]);
}
p.speed(.75, true);
assert.equal(inputs.length, 0, 'choosing a rate must not start playback');
for (const f of [65.4, 110, 220, 261.63, 440, 523.25, 880, 1046.5]) {
  const x = clip(5, f), original = x.slice();
  load(x);
  p.start(0, 5, 'once');
  const node = last(), y = node.buffer.getChannelData(0);
  assert.equal(node.playbackRate.value, 1, 'play the stretched audio at its native rate');
  assert(Math.abs(node.duration - 5 / .75) <= 1 / hz);
  assert.equal(y.length, Math.round(5 * hz / .75));
  assert(y.every(v => Number.isFinite(v) && Math.abs(v) < .421));
  assert(Math.abs(measured(y) / f - 1) < .01, f + ' Hz');
  assert.deepEqual(x, original);
}

// A steady-tone average can hide timing errors on glides and vibrato.
// Phase is measured in cycles. Compare four output cycles at a time
// with the mean frequency over the same span on the recording clock.
function movingPitch(phase) {
  const x = Float32Array.from({length:1.6 * hz},
    (_, i) => .4 * Math.sin(2 * Math.PI * phase(i / hz)));
  load(x);
  p.start(0, p.track.len, 'once');
  const y = last().buffer.getChannelData(0), crossings = [], errors = [];
  for (let i = 1; i < y.length; i++) {
    if (!(y[i - 1] < 0 && y[i] >= 0)) continue;
    const sample = i - 1 - y[i - 1] / (y[i] - y[i - 1]);
    const end = sample * .75 / hz;
    if (end < .12 || end > 1.48) continue;
    crossings.push(end);
    if (crossings.length < 5) continue;
    // The original clock advances by 0.75 s per second of playback.
    const expected = phase(end) - phase(crossings.at(-5));
    errors.push(Math.abs(1200 * Math.log2(4 * .75 / expected)));
  }
  assert(errors.length > 200);
  return errors.sort((a, b) => a - b)[Math.ceil(.95 * errors.length) - 1];
}
const slope = Math.log(4) / 1.6, speed = 2 * Math.PI * 5;
const up = movingPitch(t => 110 * Math.expm1(slope * t) / slope);
const down = movingPitch(t => -440 * Math.expm1(-slope * t) / slope);
const vibrato = movingPitch(t => 440 * t - 13 * Math.cos(speed * t) / speed);
console.log('Moving pitch P95 (cents)', {up, down, vibrato});
assert(up < 10 && down < 10 && vibrato < 12, 'follow changes at their original position');

// No adjacent sound leaking into a silent phrase. Keep an odd final sample.
const guarded = clip(6);
guarded.fill(0, hz, hz * 5 + 1);
load(guarded);
p.start(1, 5 + 1 / hz, 'spot');
assert(last().buffer.getChannelData(0).every(v => v === 0));
assert.equal(last().buffer.getChannelData(0).length, Math.round((4 * hz + 1) / .75));
const two = clip(4);
two.set(clip(2, 440), hz * 2);
load(two);
p.loop = true;
p.start(0, 4, 'range');
const cached = last().buffer, split = Math.round(hz * 2 / .75);
assert(Math.abs(measured(cached.getChannelData(0).slice(0, split)) - 220) < 1);
assert(Math.abs(measured(cached.getChannelData(0).slice(split)) - 440) < 1);
last().onended();
assert.equal(last().buffer, cached, 'a repeat reuses the most recent render');
ctx.currentTime = 1;
p.pause();
assert.equal(p.pos, .75);
p.play();
assert(Math.abs(last().duration * .75 - 3.25) <= 1 / hz);
const resumed = last();
ctx.currentTime = 2;
p.speed(1, true);
assert(resumed.stopped && !resumed.onended);
assert.equal(last().first, 1.5);
assert.equal(last().duration, 2.5);
assert.equal(last().playbackRate.value, 1);
const normal = last();
ctx.currentTime = 2.5;
p.speed(.75, true);
assert(normal.stopped && !normal.onended);
assert.equal(p.pos, 2);
assert(Math.abs(measured(last().buffer.getChannelData(0)) - 440) < 1);
p.speed(.75);
assert.equal(last().playbackRate.value, .75, 'manual rate uses the original recording');
assert.equal(last().first, 2);
assert.equal(last().buffer, p.track.buffer);
p.stop();
p.speed(.75, true);
load(clip(21));
p.start(0, 20, 'once');
assert.equal(last().playbackRate.value, 1);
for (const end of [21, .01]) {
  p.start(0, end, 'once');
  assert.equal(last().playbackRate.value, .75, 'no unbounded or sub-frame processing');
  assert.equal(last().buffer, p.track.buffer);
}
delay = true;
const count = inputs.length;
p.start(1, 5, 'once');
ctx.currentTime += 1;
assert.equal(p.playbackPosition(), 1);
assert.equal(inputs.length, count);
const stale = pending;
p.pause();
assert(stale.worker.stopped && !timeout);
p.play();
stale.deliver();
assert.equal(inputs.length, count, 'a stopped job cannot revive sound');
pending.deliver();
assert.equal(inputs.length, count + 1);
p.start(4, 8, 'once');
const cancelled = pending;
p.speed(1, true);
assert(cancelled.worker.stopped && !timeout);
cancelled.deliver();
assert.equal(inputs.length, count + 2);
p.stop();
p.speed(.75, true);
p.start(6, 10, 'once');
timeout();
assert(pending.worker.stopped && !timeout);
assert.equal(p.rate, 1, 'failed rendering falls back to the original pitch and speed');
assert.equal(last().first, 6);
pending.deliver();
assert.equal(inputs.length, count + 3);
console.log('PASS slow pitch, range, silence, clock, cache, worker cancellation and fallbacks.');
