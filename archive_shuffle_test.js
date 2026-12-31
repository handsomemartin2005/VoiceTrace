'use strict';
// Exercise the real queue policy without a sound device or browser.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(__dirname + '/archive.js', 'utf8');
function block(from, to) {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert(start >= 0 && end > start);
  return source.slice(start, end);
}

function queue(size, random) {
  const tracks = Array.from({ length: size }, () => ({ len: 8 }));
  const p = {
    tracks, index: 0, page: 'home', Math: Object.assign(Object.create(Math), { random }),
    rate: 1, temporaryRate: false, slowClip: null,
    dismissPhrases: null, track: tracks[0], redraw() {}, syncScope() {}, stop() {}, isDemo: () => false, span: () => 5, paint() {}, checkSelection() {},
    ic() {}, $: key => key === ".replaySelection" ? null : ({ setAttribute() {} }), start() {}, modal: () => ({ open: false })
  };
  vm.runInNewContext(block('function switchDisc(', 'function brush(') +
    block('const orders = [', 'function showQueue('), p);
  p.setOrder(2);
  p.advance = () => {
    const i = p.nextInQueue();
    assert(i >= 0 && i < tracks.length);
    p.playTrack(i);
    assert.deepEqual([p.a, p.b], [0, 5], 'queue playback keeps the first five seconds selected');
    return i;
  };
  return p;
}

for (const fixed of [0, .37, .54, .999]) {
  const p = queue(5, () => fixed);
  let last;
  for (let round = 0; round < 8; round++) {
    const picks = [round === 0 ? p.index : p.advance()];
    assert.notEqual(last, picks[0]);
    for (let i = 1; i < 5; i++) picks.push(p.advance());
    assert.equal(new Set(picks).size, 5, 'one appearance per round');
    last = picks[4];
  }
}
const slow = queue(3, () => 0);
slow.temporaryRate = true;
slow.rate = .75;
slow.slowClip = {pcm: slow.track};
slow.openTrack(0);
assert.equal(slow.rate, .75);
assert.equal(slow.slowClip.pcm, slow.track, 'same take keeps the practice preview');
slow.advance();
assert.equal(slow.rate, 1);
assert.equal(slow.temporaryRate, false);
assert.equal(slow.slowClip, null, 'a new track releases the previous preview');
slow.rate = .5;
slow.advance();
assert.equal(slow.rate, .5, 'explicit player speed survives the queue');

const manual = queue(4, () => 0);
manual.playTrack(2);
manual.playTrack(0);
manual.tracks.push({ len: 6 });
manual.openTrack(4);
assert.deepEqual([manual.advance(), manual.advance()].sort(), [1, 3]);
manual.setOrder(1);
assert.equal(manual.nextInQueue(), manual.index);
manual.openTrack(4);
manual.setOrder(0);
assert.equal(manual.nextInQueue(), null);
manual.setOrder(2);
assert.notEqual(manual.advance(), 4);
const single = queue(1, () => 0);
assert.equal(single.nextInQueue(), 0);
let message;
single.say = text => { message = text };
for (const step of [-1, 1]) {
  single.changeTrack(step);
  assert.match(message, /只有一首/);
  message = '';
}
single.setOrder(0);
assert.equal(single.nextInQueue(), null);
console.log('PASS V3 shuffle cycles, manual choices, import, mode changes and single-track queue.');
