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
    await page.waitForSelector(".digest [data-act=detail]");
    const times = () => page.locator(".times").textContent();
    await control("fit").click();
    const chart = page.locator(".chart");
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    await page.mouse.move(box.x + 120, box.y + 110);
    await page.mouse.down();
    await page.mouse.move(box.x + 125, box.y + 110, { steps: 5 });
    await page.mouse.up();
    const before = (await times()).split(" – ");
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    const move = async (edge, dx, cancel = false) => {
      const handle = page.locator('[data-edge="' + edge + '"]');
      assert.equal(await handle.count(), 1);
      const rect = await handle.boundingBox();
      assert.ok(rect.width >= 44 && rect.height >= 44);
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      const value = await times();
      await touch("touchStart", [{ x, y }]);
      await touch("touchMove", [{ x: x + dx, y }]);
      await page.waitForSelector(".chart .hover:visible", { timeout: 1500 });
      assert.match(await page.locator(".hover").textContent(), /起点|终点/);
      assert.equal(await times(), value);
      await touch(cancel ? "touchCancel" : "touchEnd", []);
      return (await times()).split(" – ");
    };
    assert.deepEqual(await move("a", -29, true), before);
    const left = await move("a", -29);
    assert.notEqual(left[0], before[0]);
    assert.equal(left[1], before[1]);
    const right = await move("b", 35);
    assert.equal(right[0], left[0]);
    assert.notEqual(right[1], before[1]);
    const limit = await move("a", 130);
    assert.ok(limit[0] < limit[1]);
    assert.equal(limit[1], right[1]);
    assert.deepEqual(errors, []);
    console.log("PASS #156");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
