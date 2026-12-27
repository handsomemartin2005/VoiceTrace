'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { note } = require('./probes.cjs');

// A diagnostic baseline, not technique ground truth. See docs/MIX_INSTRUMENT.md.
const rate = 16000;
const page = fs.readFileSync(__dirname + '/index.html', 'utf8');
const archive = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const engine = vm.createContext({ self: {}, postMessage(message) {
  if (message.error) throw Error(message.error);
  if (message.out) engine.out = message.out;
} });
vm.runInContext(page.match(/<script id="worker"[^>]*>([\s\S]*?)<\/script>/)[1], engine);
const visible = vm.runInContext('(' + archive.match(/function mixSegments\([\s\S]*?\n\}/)[0] + ')', engine);
function run(data) {
  engine.out = null;
  engine.self.onmessage({ data });
  assert(engine.out, 'no worker result');
  return engine.out;
}
function inspect(x, mode) {
  const out = run({ recheck: true, first: 0, x, mode, entryNote: 67,
    ctx: { source: 'synthetic' }, words: [], score: [] });
  const rows = visible(out.highs, x.length / rate);
  return { out, rows };
}

// Identical source, level, partials and duration. Vary only the depth of a
// 5 Hz LFO in cents. Integrate instantaneous frequency, not frequency * time.
function oscillator(depth, hz = 440) {
  let phase = 0;
  return Float32Array.from({ length: rate * 2 }, (_, i) => {
    const t = i / rate;
    const hzNow = hz * 2 ** (depth * Math.sin(2 * Math.PI * 5 * t) / 1200);
    phase += 2 * Math.PI * hzNow / rate;
    return .06 * (Math.sin(phase) + Math.sin(2 * phase) + .65 * Math.sin(3 * phase) + .42 * Math.sin(4 * phase));
  });
}

const backing = Float32Array.from({ length: rate * 2 }, (_, i) =>
  .018 * Math.sin(2 * Math.PI * 164.81 * i / rate) + .012 * Math.sin(2 * Math.PI * 246.94 * i / rate));
const proxy = note('steady', 440).slice(4800, 36800);
const add = x => x.map((v, i) => v + backing[i]);
// A limit of 1 means an open false positive. It may fall to 0 without
// breaking CI. --strict tests the desired end state for a rule revision.
const samples = [
  { name: 'static', x: oscillator(0), limit: 0 },
  { name: 'modulated', x: oscillator(14), limit: 1 },
  { name: 'backing only', x: backing, limit: 0 },
  { name: 'modulated + backing', x: add(oscillator(14)), limit: 1 },
  { name: 'proxy + backing', x: add(proxy), voice: true },
  { name: 'proxy dry', x: proxy, voice: true, mode: 'dry' },
];
let falsePositives = 0, retained = 0;
for (const { name, x, voice, limit, mode = 'mix' } of samples) {
  const { out, rows } = inspect(x, mode);
  assert(!out.metrics.clipped);
  if (mode === 'mix') assert(out.limitations.some(v => v.includes('伴奏')));
  if (name !== 'backing only') {
    assert(Math.abs(out.metrics.hz - 440) < 1, name + ' pitch');
    assert(out.eligibility.referenceRanges.length > 0, name + ' context');
  }
  if (voice) {
    assert.equal(rows.length, 1, name + ' lost or split the synthetic control');
    retained += rows.length;
  } else {
    assert(rows.length <= limit, name + ' exceeded the instrument baseline');
    for (const row of rows) {
      assert.equal(row.mix.dyn, null, name + ' received a strength label');
      assert.equal(row.mix.reg, 'reg.mix', name + ' received a colour label');
    }
    falsePositives += rows.length;
  }
  const high = out.highs[0];
  console.log(name, mode, {
    trackedHz: out.metrics.hz === null ? null : Math.round(out.metrics.hz),
    spreadCents: high?.mix.metrics.spreadCents,
    highs: out.highs.length, candidates: rows.length,
    strength: high?.mix.strength, colour: high?.mix.color, method: high?.mix.method,
  });
}
console.log({ falsePositives, retained, candidates: falsePositives + retained });
if (process.argv.includes('--strict')) {
  assert.equal(falsePositives, 0, 'instrument-only signals still reach the mix map');
}
