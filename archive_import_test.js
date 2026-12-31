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
const listeners = {};
const zone = {
  contains: target => target === picker || target === zone,
  classList: {
    toggle(name, active) { zone.highlighted = active },
    remove() { zone.highlighted = false }
  }
};
const timers = new Set();
const box = {
  setTimeout(fn, delay) {
    assert.equal(delay, 8000);
    timers.add(fn);
    return fn;
  },
  clearTimeout(fn) { timers.delete(fn); },
  document: {addEventListener(type, fn) { listeners[type] = fn }},
  modal: () => popup,
  pop() { popup.open = true; closeButton = {}; upload = {dataset: {}, setAttribute() {}, insertAdjacentHTML() {}} },
  $: s => ({ '#popup[open] .drop': popup.open ? zone : null, '#choose': picker, '#upload': upload, '#kind': {value: 'dry'} })[s],
  ic() {}, pause() {}, oldArt: null, sleeve() {}, makeWave() {}, tracks,
  openTrack(i) { selected = tracks[i] },
  engine: () => ({ decodeAudioData: data => data.decode() }),
  OfflineAudioContext: class {
    constructor(_, n) { this.samples = new Float32Array(n) }
    createBufferSource() { return { connect() {}, start() {} } }
    async startRendering() { return { getChannelData: () => this.samples } }
  },
  makeWorker() {
    const job = { postMessage({x}) { this.samples = x.length }, terminate() { this.stopped = true } };
    workers.push(job);
    return job;
  }
};
vm.runInNewContext(source.slice(start, end), box);
const choose = (name, decode = async () => ({duration: 1.2}), size = 4096) =>
  picker.onchange({target: {files: [{name, size, arrayBuffer: async () => ({decode})}]}});
const silent = n => Array.from({length: Math.ceil(n / 160)}, (_, i) => ({t: i / 100, f: 0, db: -120}));
const done = w => w.onmessage({data: {out: {frames: silent(w.samples)}}});
const close = esc => {
  if (esc) popup.oncancel?.();
  else closeButton.onclick?.();
  popup.close();
};

(async () => {
  // The last frame may be shorter than a hop. Silent frames are still frames.
  const n = 1601, frames = silent(n);
  assert(box.validImportFrames(frames, n));
  assert(box.validImportFrames(silent(1600), 1600));
  for (const invalid of [null, {}, [], [null], frames.slice(0, -1), [...frames, frames.at(-1)]])
    assert(!box.validImportFrames(invalid, n));
  const sparse = frames.slice();
  delete sparse[3];
  assert(!box.validImportFrames(sparse, n));
  for (const patch of [{t: .05}, {t: NaN}, {f: -1}, {f: Infinity}, {f: '220'}, {db: NaN}, {db: null}]) {
    const copy = frames.slice();
    copy[3] = {...copy[3], ...patch};
    assert(!box.validImportFrames(copy, n));
  }
  const drag = (type, target, transfer, relatedTarget = null) => {
    let blocked = false;
    const result = listeners[type]({type, target, relatedTarget, dataTransfer: transfer,
      preventDefault() { blocked = true }});
    assert.equal(blocked, type !== 'dragleave' && transfer.types.includes('Files'));
    return result;
  };
  const file = {name: 'drop.wav', size: 42, arrayBuffer: async () => ({decode: () => ({duration: 2})})};
  const transfer = {types: ['Files'], files: [file], items: [{}]};
  await drag('drop', zone, transfer);
  box.startImport();
  drag('dragenter', zone, transfer);
  assert(zone.highlighted);
  drag('dragleave', zone, transfer, picker);
  assert(zone.highlighted);
  drag('dragleave', picker, transfer);
  assert(!zone.highlighted);
  drag('dragover', {}, transfer);
  assert.equal(transfer.dropEffect, 'none');
  await drag('drop', {}, transfer);
  await drag('drop', zone, {types: ['text/plain']});
  await drag('drop', zone, {...transfer, files: [file, file]});
  assert.match(upload.textContent, /一次拖入一个/);
  await drag('drop', zone, {...transfer, items: [{webkitGetAsEntry: () => ({isDirectory: true})}]});
  assert.equal(workers.length, 0);
  drag('dragover', picker, transfer);
  assert.equal(transfer.dropEffect, 'copy');
  await drag('drop', picker, transfer);
  assert(!zone.highlighted);
  const dropped = workers.at(-1);
  assert(dropped && !dropped.stopped);
  // Only real progress can renew a wait. Retired callbacks must be inert.
  const waiting = () => {
    assert.equal(timers.size, 1);
    return [...timers][0];
  };
  const firstWait = waiting();
  dropped.onmessage({data:{p:0}});
  const nextWait = waiting();
  assert.notEqual(firstWait, nextWait);
  firstWait();
  for (const p of [.47, .73, 1]) {
    const previous = waiting();
    dropped.onmessage({data:{p}});
    const current = waiting();
    assert.notEqual(previous, current);
    dropped.onmessage({data:{p}});
    dropped.onmessage({data:{p:0}});
    assert.equal(current, waiting());
  }
  const lastWait = waiting();
  await choose('A.wav', async () => ({duration: 6.5}));
  assert(dropped.stopped);
  lastWait();
  assert.notEqual(lastWait, waiting());
  done(dropped);
  done(workers.at(-1));
  assert.equal(timers.size, 0);
  queued.shift()();
  assert.equal(box.page, 'home', 'library import keeps the archive visible');
  const a = selected;
  assert.equal(a.len, 6.5);

  for (const esc of [false, true]) {
    box.startImport();
    await choose('B.wav');
    const old = workers.at(-1);
    old.onmessage({data: {p: 1}});
    close(esc);
    assert.equal(timers.size, 0);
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
  assert.equal(timers.size, 0);
  assert.match(upload.textContent, /无法打开/);
  upload.dataset.destination = 'feedback';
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
  assert.equal(box.page, 'feedback', 'direct practice opens feedback');
  assert(retry.stopped && !popup.open);
  queued.shift()();
  const maxBytes = 256 * 1024 * 1024;
  box.startImport();
  const before = workers.length;
  for (const duration of [0.099, 360 + 1 / 16000, NaN, Infinity]) {
    await choose('invalid.wav', async () => ({duration}));
    assert.match(upload.textContent, /0\.1 秒至 6 分钟/);
  }
  await choose('oversize.wav', undefined, maxBytes + 1);
  assert.match(upload.textContent, /256 MiB/);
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
