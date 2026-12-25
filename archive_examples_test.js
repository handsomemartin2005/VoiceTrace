"use strict";
// Test catalogue data and matching without opening any user files.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const source = fs.readFileSync(__dirname + "/archive.js", "utf8");
const start = source.indexOf("const maxImportMiB"), end = source.indexOf("function openExample(", start);
assert(start >= 0 && end > start);
const { songs, match, cap } = vm.runInNewContext(source.slice(start, end) +
  "\n({songs:exampleSongs, match:exampleMatch, cap:maxImportMiB*1024*1024})");
assert.equal(cap, 256 * 1024 * 1024);
assert.equal(songs.length, 32);
assert.equal(new Set(songs.map(s => s[0])).size, 32);
const file = (name, size = 1000) => ({ name, size });
const fixtures = songs.map(([title, artist, length, at, bars]) => {
  assert(length <= 360 && at >= 0 && at + 15 <= length);
  assert.equal(bars.length, 24);
  assert(bars.every(v => Number.isInteger(v) && v >= 0 && v <= 10));
  return file(artist.replaceAll(" / ", " _ ") + " - " + title + "_EG.FLAC", cap);
});
const all = match(fixtures);
assert.equal(all.found.size, 32);
fixtures.forEach((item, id) => assert.equal(all.found.get(id), item));
const id = songs.findIndex(s => s[0] === "迟迟");
const result = match([file("薛之谦 - 迟迟（原始无损）.flac"), file("迟迟_EM.flac"),
  file("迟迟.mp3"), file("爱错.mp3", cap + 1), file("爱错.txt"),
  file("其他人 - 爱错.flac"), file("爱错现场版.mp3"), file("forever  LOVE.wav")]);
assert.equal(result.oversized, 1);
assert.deepEqual([...result.ambiguous], [id]);
assert.equal(result.found.size, 1);
assert.equal(songs[[...result.found.keys()][0]][0], "Forever Love");
console.log("PASS 32 examples, exact names, aliases, versions and size limit.");
