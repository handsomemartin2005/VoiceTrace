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
    // Supply deterministic review rows to the real selection worker's UI adapter.
    await page.evaluate(() => {
      window.Worker = class extends Worker {
        set onmessage(deliver) {
          super.onmessage = event => {
            const result = event.data.out;
            if (result?.guidance) result.guidance.issues = Array.from({ length: 8 }, (_, i) => ({
              title: "合成点评 " + i, start: 20 + i / 4, end: 22 + i / 4, evidence: "合成输入",
            }));
            deliver(event);
          };
        }
      };
    });
    await control("next").click();
    await control("studio").click();
    await page.waitForSelector(".digest [data-act=detail]");
    const times = () => page.locator(".times").textContent();
    const listen = n => page.locator('[data-review="' + n + '"]');
    const panel = page.locator("#popup");
    const state = () => page.evaluate(() => [document.querySelector(".times").textContent,
      document.querySelector(".digest").textContent, document.querySelector("#progress").value]);
    const original = await state();
    await control("detail").click();
    await page.locator("[data-feedback]").nth(3).selectOption({ index: 1 });
    const feedback = await page.locator("[data-feedback]").nth(3).inputValue();
    await listen(3).evaluate(n => n.scrollIntoView({ block: "center" }));
    const scroll = () => panel.evaluate(d => d.scrollTop);
    const before = await scroll();
    await listen(3).click();
    assert.ok(await panel.isVisible());
    assert.equal(await listen(3).getAttribute("aria-pressed"), "true");
    await listen(4).click();
    assert.equal(await listen(3).getAttribute("aria-pressed"), "false");
    assert.equal(await listen(4).getAttribute("aria-pressed"), "true");
    assert.equal(await scroll(), before);
    await listen(4).click();
    assert.equal(await listen(4).getAttribute("aria-pressed"), "false");
    await listen(3).click();
    await page.waitForSelector('[data-review="3"][aria-pressed="false"]', { timeout: 5000 });
    await listen(4).click();
    await page.keyboard.press("Escape");
    await page.waitForSelector("body:not(.running)");
    assert.deepEqual(await state(), original);
    await control("detail").click();
    assert.equal(await page.locator("[data-feedback]").nth(3).inputValue(), feedback);
    assert.deepEqual(errors, []);
    console.log("PASS #159");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
