'use strict';
const assert = require('node:assert/strict');
const { fixture } = require('./archive_eligibility_test');
const { ui, nodes, select, exported } = fixture();
const out = select(t => t < 1 ? 220 : t < 2.1 ? 440 : t < 2.9 ? 220 : t < 4.4 ? 523 : 220);
assert.equal(out.highs.length, 2);
assert.equal(ui.report.title, '逐段查看');
assert.equal(ui.report.note, '2 段');
assert.equal(ui.report.strength, undefined);
for (const surface of [nodes['#notes'].innerHTML, nodes['.digest'].innerHTML, exported()]) {
  assert.match(surface, /2 段/);
  assert.doesNotMatch(surface, /主高音/);
}
const text = exported();
assert(text.indexOf('440 Hz') < text.indexOf('523 Hz'));
for (const [i, high] of out.highs.entries()) {
  const row = ui.report.highs[i];
  assert.equal(row.start, high.start);
  assert.equal(row.end, high.end);
  for (const field of [row.label, row.description, high.mix.evidence, high.mix.strength, high.mix.color]) {
    assert(field && text.includes(field));
  }
}
select(() => 440);
assert.equal(ui.report.note, '69');
assert.doesNotMatch(exported(), /逐段查看|523 Hz/);
select(() => 220);
assert.equal(ui.report.title, '无持续高音');
assert.doesNotMatch(exported(), /逐段查看|440 Hz/);
console.log('V3 chronological high segments OK');
