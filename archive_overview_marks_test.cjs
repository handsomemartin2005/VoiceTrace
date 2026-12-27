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
      viewport: { width: 390, height: 844 },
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
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await page.waitForSelector(".digest [data-act=detail]");
    const times = () => page.locator(".times").textContent();
    const save = page.locator(".ruler [data-act=save]"), ranges = [];
    await control("fit").click();
    const box = await page.locator(".chart").boundingBox();
    for (const [start, end] of [[125, 179], [132, 204], [229, 280]]) {
      await page.mouse.move(box.x + start, box.y + 120);
      await page.mouse.down();
      await page.mouse.move(box.x + end, box.y + 120, { steps: 5 });
      await page.mouse.up();
      ranges.push(await times());
      await save.click();
    }
    const pins = page.locator(".markRail button");
    assert.equal(await pins.count(), 2);
    assert.equal(await page.locator("[data-mark]").count(), 0, "only dialog entries use data-mark");
    for (const n of [1, 0]) {
      await pins.first().click();
      await page.locator("dialog[open] [data-mark]").nth(n).click();
      assert.equal(await times(), ranges[n]);
    }
    await save.click();
    assert.equal(await pins.count(), 2);
    await pins.first().click();
    assert.equal(await times(), ranges[1]);
    const wave = page.locator(".over");
    await wave.click({ position: { x: 15, y: 30 } });
    assert.ok(Number(await page.locator("#progress").inputValue()) < 3);
    await control("home").click();
    await control("nextDisc").click();
    await control("studio").click();
    assert.equal(await pins.count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS #158");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
