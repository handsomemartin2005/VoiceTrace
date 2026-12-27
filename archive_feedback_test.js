'use strict';
const assert = require('node:assert/strict');
const { fixture } = require('./archive_eligibility_test');
const { ui, jobs, select, exported } = fixture();
const take = ui.track;
const issues = [0, 1].map(i => ({
  kind: 'transition', title: '复听音色变化', start: 1.1 + i, end: 1.5 + i,
  evidence: '证据' + i, cause: '假设' + i, advice: '练习' + i, check: '复验' + i,
}));
const result = select(() => 440);
function choose(from = 0, list = issues) {
  ui.a = from;
  // The reply must belong to these samples even when only the start moves.
  const selected = from ? select(() => 440) : result;
  ui.check();
  jobs.at(-1).onmessage({ data: { out: { ...selected, guidance: { issues: list } } } });
  return ui.report.reviews;
}
const rows = choose();
assert.equal(rows.length, 2);
assert.equal(rows[0].start, 1.1);
assert.equal(rows[0].end, 1.5);
for (const issue of issues) {
  for (const field of ['title','evidence','cause','advice','check']) assert(exported().includes(issue[field]));
}
ui.setFeedback(rows[1], '位置不准');
assert.equal(ui.getFeedback(rows[1]), '位置不准');
assert.equal(ui.getFeedback(rows[0]), '');
assert.match(exported(), /我的反馈 · 位置不准/);
assert.doesNotMatch(JSON.stringify(issues), /位置不准/);
assert.equal(ui.getFeedback(choose(.1)[1]), '');
ui.track = { ...take };
assert.equal(ui.getFeedback(choose()[1]), '');
assert.doesNotMatch(exported(), /位置不准/);
ui.track = take;
assert.equal(ui.getFeedback(choose()[1]), '位置不准');
ui.setFeedback(ui.report.reviews[1], 'invalid');
assert.equal(ui.getFeedback(ui.report.reviews[1]), '位置不准');
ui.setFeedback(ui.report.reviews[1], '');
assert.doesNotMatch(exported(), /我的反馈/);
assert.equal(choose(0, []).length, 0);
select(() => 0);
assert.doesNotMatch(exported(), /我的反馈|复听音色变化/);
select(() => 440, 15999);
assert.doesNotMatch(exported(), /我的反馈|复听音色变化/);
console.log('V3 feedback, undo, selection and same-name isolation OK');
