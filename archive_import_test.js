'use strict';
// Deterministic V3 import races. Dispatch old worker callbacks even after
// termination, and deliberately hold dialog close events until the next job.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const start = source.indexOf('let fileToken'), end = source.indexOf('function zoomTo(', start);
assert(start >= 0 && end > start);
const queued = [], workers = [], tracks = [], picker = {};
let closeButton, upload, selected = null;
const popup = {
  open: false,
  querySelector() { return closeButton },
  close() { this.open = false; queued.push(() => this.onclose()) }
};
const box = {
  modal: () => popup,
  pop() { popup.open = true; closeButton = {}; upload = {} },
  $: s => ({ '#choose': picker, '#upload': upload, '#kind': {value: 'dry'} })[s],
  ic() {}, pause() {}, oldArt: null, sleeve() {}, makeWave() {}, tracks,
  openTrack(i) { selected = tracks[i] },
  engine: () => ({ decodeAudioData: data => data.decode() }),
  OfflineAudioContext: class {
    constructor(_, n) { this.samples = new Float32Array(n) }
    createBufferSource() { return { connect() {}, start() {} } }
    async startRendering() { return { getChannelData: () => this.samples } }
  },
  makeWorker() {
    const job = { postMessage() {}, terminate() { this.stopped = true } };
    workers.push(job);
    return job;
  }
};
vm.runInNewContext(source.slice(start, end), box);
const choose = (name, decode = async () => ({duration: 1.2}), size = 4096) =>
  picker.onchange({target: {files: [{name, size, arrayBuffer: async () => ({decode})}]}});
const done = w => w.onmessage({data: {out: {frames: []}}});
const close = esc => {
  if (esc) popup.oncancel?.();
  else closeButton.onclick?.();
  popup.close();
};

(async () => {
  box.startImport();
  await choose('A.wav', async () => ({duration: 6.5}));
  done(workers.at(-1));
  queued.shift()();
  const a = selected;
  assert.equal(a.len, 6.5);

  for (const esc of [false, true]) {
    box.startImport();
    await choose('B.wav');
    const old = workers.at(-1);
    old.onmessage({data: {p: 1}});
    close(esc);
    done(old);
    assert(selected === a);
    assert.equal(tracks.length, 1);
    assert(old.stopped);
    box.startImport();
    await choose('C.wav');
    const next = workers.at(-1);
    queued.shift()();
    const message = upload.textContent;
    old.onerror();
    old.onmessage({data: {p: .5}});
    done(old);
    assert.equal(upload.textContent, message);
    assert(!next.stopped && popup.open);
    close(esc);
    queued.shift()();
  }

  box.startImport();
  let release;
  const decoding = choose('late.wav', () => new Promise(resolve => { release = resolve }));
  await new Promise(resolve => setImmediate(resolve));
  close(true);
  box.startImport();
  await choose('first.wav');
  const first = workers.at(-1);
  release({duration: 2});
  await decoding;
  queued.shift()();
  assert(workers.at(-1) === first);
  assert(!first.stopped);
  await choose('bad.wav', async () => { throw Error('decode') });
  assert(first.stopped);
  assert.match(upload.textContent, /无法打开/);
  await choose('retry.wav');
  const retry = workers.at(-1);
  retry.onmessage({data: {p: .25}});
  first.onmessage({data: {error: 'stale'}});
  first.onerror();
  done(first);
  assert.match(upload.textContent, /25%/);
  assert(!retry.stopped);
  done(retry);
  done(retry);
  assert.deepEqual(tracks.map(t => t.name), ['A.wav', 'retry.wav']);
  assert(selected === tracks[1]);
  assert(retry.stopped && !popup.open);
  queued.shift()();
  const maxBytes = 64 * 1024 * 1024;
  box.startImport();
  const before = workers.length;
  for (const duration of [0.099, 360 + 1 / 16000, NaN, Infinity]) {
    await choose('invalid.wav', async () => ({duration}));
    assert.match(upload.textContent, /0\.1 秒至 6 分钟/);
  }
  await choose('oversize.wav', undefined, maxBytes + 1);
  assert.match(upload.textContent, /64 MiB/);
  assert.equal(workers.length, before);
  assert.equal(selected, tracks[1]);
  for (const duration of [0.1, 180, 359, 360]) {
    await choose('boundary.wav', async () => ({duration}), maxBytes);
    const job = workers.at(-1);
    assert(!job.stopped);
    done(job);
    assert.equal(selected.len, duration);
    assert.equal(selected.x.length, duration * 16000);
    queued.shift()();
    if (duration < 360) box.startImport();
  }
  console.log('PASS archive duration and size boundaries, full six-minute PCM.');
  console.log('PASS archive import cancellation, late completion, reopen, replacement, decode failure and retry.');
})().catch(e => { console.error(e); process.exitCode = 1 });
