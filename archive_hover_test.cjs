// Run with Node, Playwright and a local Chromium browser. Only the built-in demo is used.
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === "win32" ? "msedge" : undefined),
    args: ["--mute-audio"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    const open = async () => {
      await page.goto(pathToFileURL(join(__dirname, "index.html")).href + "#archive");
      await page.waitForSelector(".specs");
    };
    const control = key => page.locator('[data-act="' + key + '"]').first();
    await open();
    await control("studio").click();
    const chart = page.locator(".chart"), tip = chart.locator(".hover");
    const hover = async fraction => {
      const box = await chart.boundingBox();
      await page.mouse.move(box.x + 62 + (box.width - 62) * fraction, box.y + 110);
      return tip.textContent();
    };
    await control("fit").click();
    const selection = () => page.locator(".ruler .times").innerText();
    const initial = await selection();
    const simple = await hover(16.19 / 40);
    assert.match(simple, /^00:16\.19.*点击定位/);
    assert.doesNotMatch(simple, /Hz|dB/);
    await page.locator('[data-view="volume"]').click();
    assert.equal(await tip.isVisible(), false);
    assert.equal(await hover(16.19 / 40), simple);
    await page.locator('[data-view="pitch"]').click();
    await page.locator('[data-layout="pro"]').click();
    assert.equal(await selection(), initial);
    const before = await hover(16.19 / 40);
    assert.match(before, /Hz/);
    await page.locator('[data-view="volume"]').click();
    assert.equal(await tip.isVisible(), false);
    const reading = await hover(16.19 / 40);
    console.log("pitch", before, "level", reading);
    assert.match(reading, /-14\.7 dB/);
    assert.doesNotMatch(reading, /Hz/);
    assert.equal(reading.slice(0, 8), before.slice(0, 8));
    // The first note starts at zero amplitude. Its -100 dB floor is still a valid level.
    assert.match(await hover(0.0002), /-100\.0 dB/);
    await page.locator('[data-view="pitch"]').click();
    assert.doesNotMatch(await hover(0.0002), /Hz|dB/);
    assert.equal(await hover(16.19 / 40), before);
    await page.locator('[data-layout="beginner"]').click();
    assert.equal(await tip.isVisible(), false);
    assert.equal(await selection(), initial);
    assert.equal(await hover(16.19 / 40), simple);
    assert.deepEqual(errors, []);
    console.log("PASS #154");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
