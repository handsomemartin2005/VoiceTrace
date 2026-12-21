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
const code = block('function labelAction(', 'function level()') +
  block('function bottom()', 'function studio()') +
  block('let rounds = null;', 'function speed(') +
  block('function update()', 'function span()') +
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
    $: id => ui[id] ??= { classList: { toggle() {} }, insertAdjacentHTML() {}, getAttribute(k) { return this[k] }, setAttribute(k, v) { this[k] = v },
      style: { setProperty() {} }, setPointerCapture() {} },
    all: () => [], document: { body: { classList: { toggle() {} } } },
    image() {}, bt() {}, esc() {}, showOrder() {}, muted: false, volume: 1,
    clamp: (x, min, max) => Math.min(max, Math.max(min, x)), tm: x => String(x),
    ic() {}, level() {}, say() {}, engine() {}, stageTitle: () => '选段',
    requestAnimationFrame(fn) { frame = fn }, cancelAnimationFrame() { frame = null },
    track: { len: 9, buffer: {} }, report: { spot: [3, 4] }, ctx, gain: {},
    order: 0, orders: [{ name: '顺序播放' }],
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
    assert.equal(p.ui['[data-act=play]']['aria-label'], '暂停播放');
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
const word = player(true);
word.start(3, 3.25, 'word', 3);
assert.match(word.ui['#playScope'].textContent, /单音一次/);
assert.equal(word.ui['#tracksub'].textContent, '单音一次');
word.source.onended();
assert(!word.playing && word.calls.length === 1 && word.loop);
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

function dragProgress(p, end, cancel = false) {
  const progress = p.ui['#progress'];
  const pointer = { pointerId: 2, button: 0, isPrimary: true };
  const count = p.calls.length;
  const old = p.pos;
  progress.onpointerdown?.(pointer);
  for (let i = 1; i <= 10; i++) {
    progress.value = old + (end - old) * i / 10;
    progress.oninput({ target: progress });
    if (p.playing) p.advance(.02);
    assert.equal(p.calls.length, count, 'drag must not start audio');
  }
  assert.equal(progress.value, end);
  assert.equal(Number(p.ui['#now'].textContent), end);
  if (cancel) progress.onpointercancel(pointer);
  else progress.onpointerup(pointer);
  progress.onlostpointercapture?.(pointer);
  progress.onpointerup(pointer);
}

const live = player();
live.bottom();
live.act('play');
const first = live.source;
dragProgress(live, 5);
assert.deepEqual(live.calls, [[2, 7], [5, 4]]);
assert(first.stopped && first.onended === null);
const active = live.source;
dragProgress(live, 7, true);
assert.equal(live.source, active);
assert.equal(live.ui['#progress'].value, live.pos);
assert.equal(live.calls.length, 2);
live.act('play');
dragProgress(live, 4);
assert(!live.playing && live.calls.length === 2);
const slider = live.ui['#progress'];
slider.value = 4.01;
slider.oninput({ target: slider });
assert.equal(live.pos, 4.01);
live.act('play');
dragProgress(live, 9);
assert(!live.playing && live.pos === 9);
const fractional = player();
fractional.track.len = 9.006;
fractional.bottom();
fractional.act('play');
dragProgress(fractional, 9);
assert(!fractional.playing && fractional.pos === fractional.track.len);
const selection = player(true);
selection.bottom();
selection.act('only');
dragProgress(selection, 7);
assert(!selection.loop && selection.playing && selection.action === 'all');
assert.deepEqual(selection.calls.at(-1), [7, 2]);
console.log('PASS V3 pointer seek preview, cancel, paused and keyboard seek, loop exit and end.');
