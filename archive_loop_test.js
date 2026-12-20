'use strict';
// Exercise the V3 transport with a deterministic audio clock. No device, file
// import or timer is needed to verify the actual start times and end callbacks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const text = fs.readFileSync(__dirname + '/archive.js', 'utf8');
function block(from, to) {
  const start = text.indexOf(from), end = text.indexOf(to, start);
  assert(start >= 0 && end > start);
  return text.slice(start, end);
}
const code = block('let rounds = null;', 'function speed(') +
  block('function sync()', 'function span()') +
  block('function act(key)', 'document.addEventListener("click"');

function player(loop = false, pos = 2) {
  const ui = {}, calls = [];
  let frame;
  const ctx = {
    currentTime: 0,
    createBufferSource() {
      return { playbackRate: {}, connect() {}, disconnect() {},
        start(when, from, length) { calls.push([from, length]) },
        stop() { this.stopped = true } };
    }
  };
  const p = {
    $: id => ui[id] ??= { classList: { toggle() {} }, setAttribute(k, v) { this[k] = v } },
    all: () => [], document: { body: { classList: { toggle() {} } } },
    ic() {}, level() {}, say() {}, update() {}, engine() {}, stageTitle: () => '选段',
    requestAnimationFrame(fn) { frame = fn }, cancelAnimationFrame() { frame = null },
    track: { len: 9, buffer: {} }, report: { spot: [3, 4] }, ctx, gain: {},
    a: 2, b: 6, pos, loop, playing: false, paused: false, rate: 1, action: null,
    source: null, raf: null, geo: null, drag: null, page: 'studio'
  };
  vm.runInNewContext(code, p);
  return Object.assign(p, { ui, calls, advance(s) { ctx.currentTime += s; frame() } });
}

for (const mode of ['context', 'spot']) {
  for (const pause of [false, true]) {
    const p = player();
    p.act(mode);
    p.advance(mode === 'context' ? 2.5 : .5);
    assert.equal(p.pos, 3.5);
    if (pause) p.act('play');
    const old = p.source;
    p.act('loop');
    assert.equal(p.ui['[data-act=loop]']['aria-pressed'], true);
    if (pause) {
      assert.equal(p.playing, false);
      assert.equal(p.calls.length, 1);
      assert.equal(p.ui['#tracksub'].textContent, '已暂停');
      p.act('play');
    } else {
      assert(old.stopped && old.onended === null);
    }
    assert.equal(p.ui['#tracksub'].textContent, '选区循环');
    assert.deepEqual(p.calls.at(-1), [2, 4]);
    p.source.onended();
    assert.equal(p.calls.length, 3);
    assert.deepEqual(p.calls.at(-1), [2, 4]);
    p.act('loop');
    p.source.onended();
    assert(!p.playing && !p.loop);
    assert.deepEqual([p.a, p.b, p.pos], [2, 6, 2]);
  }
  // A loop preference alone must not turn one-off previews into loops.
  const preview = player(true);
  preview.act(mode);
  preview.source.onended();
  assert(!preview.playing && preview.loop && preview.calls.length === 1);
}
const range = player();
range.act('only');
range.advance(1);
range.act('loop');
assert.equal(range.calls.length, 1);
assert.equal(range.pos, 3);
range.source.onended();
assert.deepEqual(range.calls, [[2, 4], [2, 4]]);
for (const [mode, elapsed] of [['play', 3], ['context', .2]]) {
  const p = player(false, 0);
  p.act(mode);
  p.advance(elapsed);
  p.act('loop');
  assert.deepEqual(p.calls.at(-1), [2, 4]);
}
const practice = player(true);
practice.start(2, 6, 'round', 2, { number: 1, count: 3, gap: 2 });
for (const finish of [4, 10]) {
  practice.ctx.currentTime = finish;
  practice.source.onended();
  assert.equal(practice.when, finish + 2);
  practice.advance(1);
  assert.equal(practice.pos, 2, 'stay on the start boundary during a gap');
}
practice.ctx.currentTime = 16;
practice.source.onended();
assert.deepEqual(practice.calls, [[2, 4], [2, 4], [2, 4]]);
assert(!practice.playing && practice.loop);
const cancelPlan = player();
cancelPlan.start(2, 6, 'round', 2, { number: 1, count: 3, gap: 2 });
cancelPlan.advance(4);
cancelPlan.source.onended();
const pending = cancelPlan.source;
cancelPlan.pause();
assert(pending.stopped && pending.onended === null);
assert.equal(cancelPlan.pos, 2);

console.log('PASS archive one-off previews, active and paused loop switching, range and full track.');
