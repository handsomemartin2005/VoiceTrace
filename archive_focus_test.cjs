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
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await page.waitForSelector(".digest [data-act=detail]");
    const tools = page.locator(".tools");
    const snapshot = () => page.evaluate(() => [
      document.querySelector(".times").textContent,
      document.querySelector("#progress").value,
      document.querySelector(".digest").textContent,
      document.querySelector(".zoom output").textContent,
      document.querySelector(".chart .needle").style.left,
    ]);
    const focus = tools.getByRole("button", { name: "聚焦选区" });
    assert.equal(await focus.count(), 1);
    for (const position of ["middle", "start", "end"]) {
      if (position !== "middle") {
        await control("fit").click();
        const box = await page.locator(".chart").boundingBox();
        const x = position === "start" ? box.x + 63 : box.x + box.width - 2;
        await page.mouse.move(x, box.y + 100);
        await page.mouse.down();
        await page.mouse.move(x + (position === "start" ? 35 : -35), box.y + 100, { steps: 3 });
        await page.mouse.up();
        await page.waitForSelector(".digest [data-act=detail]");
      }
      const before = await snapshot();
      await focus.click();
      const during = await snapshot();
      assert.deepEqual(during.slice(0, 3), before.slice(0, 3));
      assert.notEqual(before[3], during[3]);
      await tools.getByRole("button", { name: "返回原视窗" }).click();
      assert.deepEqual(await snapshot(), before);
    }
    await focus.click();
    await control("home").click();
    await control("nextDisc").click();
    await control("studio").click();
    assert.equal(await focus.count(), 1);
    assert.deepEqual(errors, []);
    console.log("PASS #157");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
