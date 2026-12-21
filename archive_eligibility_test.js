'use strict';
// Exercise the V3 selection adapter with real Worker output, no browser or real recordings.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture() {
  const archive = fs.readFileSync(__dirname + '/archive.js', 'utf8');
  const script = fs.readFileSync(__dirname + '/index.html', 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  const jobs = [], nodes = {}, noop = () => {};
  let download;
  const ui = vm.createContext({
    version: 0, worker: null, index: 0, a: 0, b: 5, track: { name: 'synthetic', len: 5 },
    $: key => nodes[key] ??= {}, all: () => [], stageTitle: () => '选区', drawWave: noop,
    serial: () => String(ui.index + 1).padStart(3, "0"),
    isDemo: () => false, tm: t => t.toFixed(1), sec: String, esc: String, ic: String, bt: String,
    midi: f => 69 + 12 * Math.log2(f / 440), pitch: String,
    makeWorker() {
      const job = { terminate: noop, postMessage(data) { this.data = data; } };
      jobs.push(job);
      return job;
    },
    document: { createElement: () => ({ click: noop }) }, setTimeout: noop,
    Blob: class { constructor(parts) { download = parts.join(''); } },
    URL: { createObjectURL: noop }
  });
  const block = (first, last) => archive.slice(archive.indexOf('function ' + first + '('), archive.indexOf(last, archive.indexOf('function ' + first + '(')));
  vm.runInContext(block('brief', 'function drawWave(') + block('check', 'function makeWorker(') +
    block('exportFile', 'let fileToken'), ui);

  function select(frequency, samples = 80000) {
    ui.b = samples / 16000;
    ui.track.x = Float32Array.from({ length: samples }, (_, i) => {
      const t = i / 16000, phase = 2 * Math.PI * frequency(t) * t;
      return .35 * Math.sin(phase) + .1 * Math.sin(2 * phase) + .06 * Math.sin(3 * phase);
    });
    ui.check();
    if (ui.report) return;
    const job = jobs.at(-1);
    let out;
    const engine = vm.createContext({ self: {}, postMessage(msg) {
      if (msg.error) throw Error(msg.error);
      if (msg.out) out = msg.out;
    } });
    vm.runInContext(script, engine);
    engine.self.onmessage({ data: job.data });
    assert(out);
    job.onmessage({ data: { out } });
    ui.brief();
    return out;
  }
  return { ui, nodes, jobs, select, exported() { ui.exportFile(); return download; } };
}

if (require.main === module) {
  const { ui, nodes, jobs, select, exported } = fixture();
  for (const freq of [t => t % 1 < .6 ? 440 : 0, () => 0]) {
    const result = select(freq);
    if (result.metrics.voicedPct) assert(result.metrics.voicedPct > 55);
    assert.equal(result.eligibility.referenceRanges.length, 0);
    assert.equal(ui.report.title, '暂不判断');
    assert.equal(ui.report.why, result.eligibility.reason);
    assert.deepEqual([...ui.report.spot], [0, 5]);
    for (const text of [nodes['#notes'].innerHTML, nodes['.digest'].innerHTML, exported()]) {
      assert(text.includes(result.eligibility.reason));
      assert.doesNotMatch(text, /无持续高音|暂无明确复听点|循环练这一句/);
    }
  }
  const stale = jobs.at(-1), high = select(() => 440);
  assert.equal(ui.report.title, high.highs[0].mix.result);
  const current = ui.report;
  stale.onmessage({ data: { out: {} } });
  assert.equal(ui.report, current);
  select(() => 220);
  assert.equal(ui.report.title, '无持续高音');
  const count = jobs.length;
  select(() => 440, 15999);
  assert.equal(ui.report.title, '仅回听');
  assert.equal(jobs.length, count);
  select(() => 0, 16000);
  assert.equal(jobs.length, count + 1);
  assert.equal(ui.report.title, '暂不判断');
  console.log('V3 selection eligibility OK');
}
module.exports = { fixture };
