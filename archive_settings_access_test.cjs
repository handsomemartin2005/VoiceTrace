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
      viewport: { width: 320, height: 568 },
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
    const nav = page.locator("header nav"), dialog = page.locator("#popup");
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      const settings = nav.getByRole("button", { name: "设置", exact: true });
      console.log(width, await control("settings").boundingBox(), await nav.ariaSnapshot());
      assert.equal(await settings.count(), 1);
      const box = await settings.boundingBox(), link = await nav.locator("a").boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44 && link.x + link.width <= box.x + 0.5);
      assert.ok(box.x + box.width <= width && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.mouse.click(box.x + 5, box.y + 6);
      assert.ok(await dialog.isVisible());
      await page.keyboard.press("Escape");
      await nav.locator("a").focus();
      await page.keyboard.press("Tab");
      assert.ok(await settings.evaluate(node => node === document.activeElement));
      await page.keyboard.press("Enter");
      await control("close").click();
      assert.ok(await settings.evaluate(node => node === document.activeElement));
    }
    assert.deepEqual(errors, []);
    console.log("PASS #153");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
