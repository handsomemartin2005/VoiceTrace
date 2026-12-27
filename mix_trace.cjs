'use strict';
// Local diagnostics for the archive's whole-track and selection rechecks.
// No network, player, model, score, lyrics, storage or user templates.
const fs = require('node:fs');
const vm = require('node:vm');
const rate = 16000;
const page = fs.readFileSync(__dirname + '/index.html', 'utf8');
const archive = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const engine = vm.createContext({ self: {}, postMessage(message) {
  if (message.error) throw Error(message.error);
  if (message.out) engine.out = message.out;
} });
vm.runInContext(page.match(/<script id="worker"[^>]*>([\s\S]*?)<\/script>/)[1], engine);
const high = vm.runInContext('VoiceHigh', engine);
const visible = vm.runInContext('(' + archive.match(/function mixSegments\([\s\S]*?\n\}/)[0] + ')', engine);

function analyse(x, first, mode, entryNote) {
  engine.out = null;
  engine.self.onmessage({ data: { x, first, mode, entryNote, recheck: true,
    ctx: { source: 'take-0' }, words: [], score: [] } });
  if (!engine.out) throw Error('No worker result');
  return engine.out;
}

const overlaps = (row, target) => row.start < target.end && row.end > target.start;
const round = value => Number.isFinite(value) ? Number(value.toFixed(2)) : null;

// Reuse the track's reference calculation, not a percentile of the target.
// The counts below are observations, never an alternative classifier.
function describe(out, target) {
  const reference = high.reference(out.frames, out.mode, out.entryNote);
  const frames = out.frames.filter(v => v.t >= target.start && v.t < target.end);
  // Keep this diagnostic mask in sync with high.js usable() at v2.5.0.
  const valid = frames.filter(v => v.f > 50 && v.f <= 1650 && Number.isFinite(v.db) &&
    v.db > -70 && v.conf >= (out.mode === 'mix' ? .62 : .53));
  const breaks = [];
  for (let i = 1; i < valid.length; i++) {
    const gap = valid[i].t - valid[i - 1].t;
    if (gap > .095) breaks.push([valid[i - 1].t, valid[i].t]);
  }
  const context = out.eligibility.referenceRanges.filter(r => overlaps(r, target));
  const rows = out.highs.filter(r => overlaps(r, target));
  const candidates = visible(out.highs, out.end).filter(r => overlaps(r, target));
  const pitches = valid.map(v => v.f).sort((a, b) => a - b);
  return {
    start: out.start, end: out.end, entryNote: out.entryNote, context,
    thresholdHz: round(reference.hz), referenceDb: round(reference.baseDb),
    frames: frames.length, usable: valid.length, medianHz: round(pitches[Math.floor((pitches.length - 1) / 2)]),
    breaks, aboveThreshold: valid.filter(v => v.f >= reference.hz).length,
    highs: rows.map(({start, end, hz, delta, mix, cause}) => ({
      start, end, hz, delta, trigger: mix.trigger, method: mix.method,
      register: mix.reg, strength: mix.strength, colour: mix.color, cause,
      coveragePct: mix.metrics.coveragePct, spreadCents: mix.metrics.spreadCents,
      octaveUncertainPct: mix.metrics.octaveUncertainPct,
    })),
    candidates: candidates.map(({start, end}) => ({ start, end })),
    observation: out.eligibility.listenOnly ? '不足一秒，仅供回听' :
      !context.length ? '缺少连续的可靠音高范围' :
      !rows.length ? '没有重叠的高音行，核对起始音、断点和持续时间' :
      !candidates.length ? '已评估高音，未进入混声候选。请看每行原因' :
      '有可显示的候选，仍需回听确认声源',
  };
}

function trace(x, start, end, mode = 'mix', entryNote = 67) {
  const first = Math.round(start * rate), last = Math.round(end * rate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || first < 0 || last > x.length || last <= first ||
      !['mix', 'dry'].includes(mode) || !Number.isInteger(entryNote) || entryNote < 55 || entryNote > 84) {
    throw Error('请检查起止秒数、音频长度、模式和起始音。');
  }
  const target = { start: first / rate, end: last / rate };
  const whole = describe(analyse(x, 0, mode, entryNote), target);
  // Archive's manual selection has its own default, even when experimenting
  // with a different entry note for the whole track.
  const selection = describe(analyse(x.slice(first, last), first, mode, 67), target);
  return { mode, target, whole, selection };
}

module.exports = { trace };

async function main() {
  const [flag, start, end, mode, entry = '67'] = process.argv.slice(2);
  if (flag !== '--s16le' || !start || !end || !mode || process.stdin.isTTY)
    throw Error('用法：16 kHz 单声道原始 PCM | node mix_trace.cjs --s16le 开始秒 结束秒 mix或dry [起始音编号]');
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 6 * 60 * rate * 2) throw Error('超过 v2.5.0 工作台的六分钟导入范围。');
    chunks.push(chunk);
  }
  const data = Buffer.concat(chunks);
  if (!size || size % 2 || data.toString('ascii', 0, 4) === 'RIFF') throw Error('需要无文件头的 16 位单声道 PCM。');
  const x = Float32Array.from({ length: size / 2 }, (_, i) => data.readInt16LE(2 * i) / 32768);
  console.log(JSON.stringify(trace(x, Number(start), Number(end), mode, Number(entry)), null, 2));
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
