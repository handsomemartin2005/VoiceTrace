'use strict';
// Exercise the playback path with a fresh AudioBuffer-like copy on each play.
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const src = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const target = { addEventListener() {} };
const modal = () => ({ ...target, open: true, querySelector: () => target });
const panel = { isConnected: true, querySelector: () => ({}) };
const engine = () => ({
  createBufferSource() { return { connect() {}, disconnect() {}, start() {}, stop() {} }; },
  createBuffer(channels, length, rate) {
    assert.equal(channels, 1);
    assert.equal(rate, 16000);
    const data = new Float32Array(length);
    return { copyToChannel: x => data.set(x), getChannelData: () => data };
  }
});
const env = { pause() {}, modal, document: target, AbortController, engine, muted: false, volume: 1, gain: {} };
vm.runInNewContext(src.slice(src.indexOf('function collectionAudition('), src.indexOf('// Pair only an explicit retry')), env);
const retry = env.collectionAudition(panel, '[role=status]', { softenCuts: true });
const other = env.collectionAudition(panel, '[role=status]');
function verify(x, first, last) {
  const original = x.slice(), part = x.slice(first, last);
  const read = (player, loop = false) => {
    const node = player.play(x, first, last - first, 'test', loop);
    assert.equal(node.loop, loop);
    return node.buffer.getChannelData(0);
  };
  const y = read(retry);
  assert.equal(y.length, part.length);
  if (first) assert.equal(Math.abs(y[0]), 0);
  if (last < x.length) assert.equal(Math.abs(y.at(-1)), 0);
  const n = Math.min(64, Math.max(1, Math.floor(y.length / 2)));
  for (let i = 0; i < y.length; i++) {
    const dist = Math.min(first ? i : Infinity, last < x.length ? y.length - 1 - i : Infinity);
    if (dist >= n) assert.equal(y[i], part[i]);
    else {
      assert(Math.abs(y[i]) <= Math.abs(part[i]));
      assert(Math.abs(y[i] - part[i] * Math.sin(Math.PI * dist / (2 * n)) ** 2) < 1e-7);
    }
  }
  assert.deepEqual(read(retry), y); // Replaying must not multiply the ramp again.
  assert.deepEqual(read(other), part);
  assert.deepEqual(read(other, true), part);
  assert.deepEqual(x, original);
}
const tone = Float32Array.from({length: 2048}, (_, i) => .5 * Math.sin(Math.PI * 2 * 220 * (i + 3) / 16000));
for (const first of [0, 1, 17, 39, 65, 272]) {
  for (const last of [1003, 1330, 2039, tone.length]) verify(tone, first, last);
}
verify(new Float32Array(16000), 400, 840);
for (const size of [1, 2, 3, 7, 63, 64, 126, 127, 128, 129]) {
  for (const offset of [0, 1, tone.length - size]) verify(tone, offset, offset + size);
}
console.log('PASS retry cut boundaries, untouched interior, repeat, other players and source');
