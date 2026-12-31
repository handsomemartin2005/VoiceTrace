'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const app = fs.readFileSync(__dirname + '/archive.js', 'utf8');
const code = app.slice(app.indexOf('function retryWindow('), app.indexOf('function showRetry('));
const locate = vm.runInNewContext(code + '\nretryWindow');
const part = { first: 12001, last: 28001 };
for (const [first, last, state, left, right] of [
  [0, 12001, 'apart'], [28001, 50000, 'apart'], [12001, 28001, 'same'],
  [1, 32001, 'inside', .375, .125], [12001, 44001, 'inside', 0, .5],
  [4001, 20001, 'partial', .5, 0], [20001, 36001, 'partial', 0, .5],
  [16001, 24001, 'partial', 0, 0], [0, 12002, 'partial', 12001/12002, 0],
  [28000, 44000, 'partial', 0, 15999/16000],
]) {
  const window = locate(part, first, last);
  assert.equal(window.state, state);
  assert.equal(window.left, left);
  assert.equal(window.right, right);
}
console.log('PASS comparison interval containment, clips, exact boundaries and single samples');
