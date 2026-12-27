// Integer sample boundaries, without a microphone or audio decoding.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const begin = source.indexOf('function practiceGrid(');
const end = source.indexOf('function practiceSummary(', begin);
assert(begin >= 0 && end > begin);
const grid = vm.runInNewContext(source.slice(begin,end) + '\npracticeGrid');
const rate = 16000, width = rate * 5, max = rate * 360;
let cases = 0;
for (let multiple = 0; multiple <= 72; multiple++) {
  for (const extra of [-1, 0, 1, 80, 159, 160, 161, 1600, 15999, 16000, 16001]) {
    const length = multiple * width + extra;
    if (length < 1600 || length > max) continue;
    const take = { x: { length } };
    const {count,range} = grid(take);
    let cursor = 0;
    for (let i=0; i<count; ++i) {
      const {first,last} = range(i);
      assert.equal(first, cursor, 'no missing or duplicated samples');
      assert.equal(first, i * width);
      assert(last <= length && last - first >= 160 && last - first < width + 160);
      assert.equal(grid(take,first/rate).part, i);
      assert.equal(grid(take,(last-1)/rate).part, i);
      cursor = last;
    }
    assert.equal(cursor, length);
    if (multiple && extra >= 0) {
      assert.equal(count, multiple + Number(extra >= 160));
      assert.equal(range(count-1).last, length);
    }
    cases++;
  }
}
console.log('PASS feedback intervals through six minutes,', cases, 'sample lengths');
