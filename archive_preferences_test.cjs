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
      viewport: { width: 320, height: 480 },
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
    const settings = control("settings"), keys = control("keys"), panel = page.locator("#popup");
    await settings.focus();
    await page.keyboard.press("Enter");
    await page.locator("#prefRate").selectOption("0.75");
    for (let i = 0; i < 3; i++) {
      await keys.focus();
      const top = await panel.evaluate(p => p.scrollTop);
      await page.keyboard.press("Enter");
      assert.ok(await panel.getByRole("heading", { name: "键盘快捷键" }).isVisible());
      const back = panel.getByRole("button", { name: "返回偏好设置" });
      assert.equal(await back.count(), 1);
      await page.keyboard.press("Space");
      assert.ok(await keys.evaluate(b => b === document.activeElement));
      assert.equal(await page.locator("#prefRate").inputValue(), "0.75");
      assert.equal(await panel.evaluate(p => p.scrollTop), top);
    }
    await page.keyboard.press("Escape");
    assert.ok(await settings.evaluate(b => b === document.activeElement));
    await page.keyboard.press("?");
    assert.ok(await panel.isVisible());
    assert.equal(await panel.getByText("返回偏好设置").count(), 0);
    await page.keyboard.press("Escape");
    assert.equal(await panel.isVisible(), false);
    assert.equal(await page.locator("body.running").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS #165");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
