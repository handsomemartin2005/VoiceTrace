'use strict';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { note } = require('./probes.cjs');
const { trace } = require('./mix_trace.cjs');
const rate = 16000;
const tone = (hz, level = 0) => note('steady', hz, level).slice(3000, 3000 + 2 * rate);
const track = (hz, level) => {
  const x = new Float32Array(6 * rate);
  x.set(tone(220));
  x.set(tone(hz, level), 2 * rate);
  x.set(tone(220), 4 * rate);
  return x;
};

// Identical source samples. Only the context changes between the two passes.
const quiet = trace(track(440, -13), 2, 4);
assert.equal(quiet.whole.highs.length, 1);
assert.equal(quiet.whole.candidates.length, 0);
assert(quiet.whole.highs[0].delta < -8);
assert.equal(quiet.whole.highs[0].method, 'insufficient');
assert(Math.abs(quiet.selection.highs[0].delta) < 1);
assert.equal(quiet.selection.candidates.length, 1);
assert.equal(quiet.selection.highs[0].strength, '强弱待定');
assert.equal(quiet.selection.highs[0].colour, '暂不细分');
assert.equal(quiet.selection.candidates[0].start, 2);
assert.equal(quiet.selection.candidates[0].end, 4);
const relative = trace(track(330), 2, 4);
assert.equal(relative.whole.candidates.length, 1);
assert.equal(relative.whole.highs[0].trigger, '相对音区');
assert(relative.whole.thresholdHz < 330 && relative.selection.thresholdHz > 330);
assert.equal(relative.selection.highs.length, 0);

const voice = tone(440);
const denied = trace(voice, .1, .7, 'dry', 72);
assert.equal(denied.whole.aboveThreshold, 0);
assert.equal(denied.selection.entryNote, 67);
assert.match(denied.selection.observation, /仅供回听/);
const broken = trace(voice.map((v, i) => i % 8000 < 6000 ? v : 0), 0, 2);
assert(broken.whole.usable > 100 && broken.whole.breaks.length >= 3);
assert.equal(broken.whole.context.length, 0);
assert.equal(broken.whole.candidates.length, 0);
const fixed = trace(voice.map((_, i) => .15 * Math.sin(2 * Math.PI * 440 * i / rate)), 0, 2);
assert.equal(fixed.whole.highs.length, 1);
assert.equal(fixed.whole.candidates.length, 0);
assert.match(fixed.whole.highs[0].cause, /机械|单音/);
for (const args of [[-1, 1], [0, 3], [1, 1], [0, 1, 'unknown'], [0, 1, 'mix', 85]]) {
  assert.throws(() => trace(voice, ...args), /起止/);
}

// Feed only generated samples, without temporary files.
const input = Buffer.alloc(2 * voice.length);
voice.forEach((v, i) => input.writeInt16LE(Math.round(v * 32767), i * 2));
const result = spawnSync(process.execPath, [__dirname + '/mix_trace.cjs', '--s16le', '.25', '1.75', 'mix'], { input });
assert.equal(result.status, 0, String(result.stderr));
const report = JSON.parse(result.stdout);
assert.equal(report.whole.candidates.length, 1);
assert.equal(report.selection.candidates[0].start, .25);
assert.equal(report.selection.candidates[0].end, 1.75);
assert.equal(typeof report.whole.frames, 'number');
console.log('PASS mix trace: level, relative pitch, boundaries, gaps, sine, PCM input');
