// Run with Node, Playwright and a local Chromium browser. Only synthetic inputs are used.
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
    function fixture(frequency, seconds = 10) {
      const samples = seconds * 16000, wave = Buffer.alloc(44 + samples * 2);
      wave.write('RIFF'); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8);
      wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
      wave.writeUInt32LE(16000, 24); wave.writeUInt32LE(32000, 28);
      wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34);
      wave.write('data', 36); wave.writeUInt32LE(samples * 2, 40);
      let phase = 0;
      for (let i = 0; i < samples; i++) {
        const t = (i / 16000) % 5;
        const note = t < 1.6 ? .62 * Math.sin(2 * Math.PI * 5 * t)
          : t < 2.2 ? 0 : t < 2.6 ? (t - 2.2) * 10
          : t < 3.2 ? 4 : [2, 0, -2, -4, -2, 0, 2, 0, -2, -4][Math.floor((t - 3.2) / .18)] ?? 0;
        phase += 2 * Math.PI * frequency * 2 ** (note / 12) / 16000;
        const value = !frequency ? 0 : 12500 * Math.sin(phase) + 2600 * Math.sin(2 * phase);
        wave.writeInt16LE(Math.round(value), 44 + i * 2);
      }
      return { name: '合成&同名轨.wav', mimeType: 'audio/wav', buffer: wave };
    }

    for (const seconds of [7, 12]) {
      await control("import").click();
      await page.setInputFiles("#choose", fixture(245, seconds));
      await page.waitForFunction(s => +document.querySelector("#progress").max === s, seconds);
    }
    await control("play").click();
    await control("library").click();
    const search = page.getByRole("searchbox"), rows = page.locator(".library [data-track]:visible");
    const filter = page.locator("#trackSource");
    assert.equal(await search.count(), 1);
    assert.equal(await rows.count(), 5);
    await search.fill("合成&同名");
    assert.equal(await rows.count(), 2);
    assert.match(await rows.first().innerText(), /00:07/);
    assert.match(await rows.last().innerText(), /00:12/);
    assert.equal(await rows.last().getAttribute("aria-current"), "true");
    await filter.selectOption("demo");
    assert.equal(await rows.count(), 0);
    assert.match(await page.locator(".library").innerText(), /没有匹配/);
    await control("clearSearch").click();
    assert.equal(await rows.count(), 5);
    await filter.selectOption("local");
    assert.equal(await rows.count(), 2);
    await search.fill("vt-004");
    assert.equal(await rows.count(), 1);
    assert.equal(await rows.first().getAttribute("data-track"), "3");
    assert.ok(await page.locator("body.running").count());
    await rows.first().click();
    assert.equal(await page.locator("#progress").getAttribute("max"), "7");
    await control("library").click();
    assert.equal(await rows.count(), 5);
    await page.setViewportSize({ width: 320, height: 568 });
    assert.ok(await page.locator(".library").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.deepEqual(errors, []);
    console.log("PASS #164");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
