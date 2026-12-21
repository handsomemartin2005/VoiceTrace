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
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(pathToFileURL(join(__dirname, "index.html")).href);
    const screen = name => page.waitForFunction(key => document.body.dataset.screen === key, name);
    const movingRecord = async () => {
      await page.waitForFunction(() => document.getAnimations().some(a =>
        a.effect.pseudoElement?.includes("view-transition-group(vt-record)")), null, { timeout: 3000 });
    };
    const settle = () => page.waitForFunction(() => !document.getAnimations().some(a =>
      a.effect?.pseudoElement?.includes("view-transition") && a.playState === "running"));
    await page.locator("#enterArchive").click();
    await movingRecord();
    await settle();
    assert.equal(await page.locator("#cover").count(), 0);
    await page.evaluate(() => {
      window.startCount = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.startCount++;
        return start.apply(this, args);
      };
    });
    await control("play").click();
    for (const name of ["studio", "home"]) {
      await control(name).click();
      await screen(name);
      await movingRecord();
      await settle();
      assert.equal(await page.locator("footer .play").count(), 1);
    }
    for (const name of ["studio", "home", "studio"]) {
      await control(name).click();
      await screen(name);
    }
    await settle();
    assert.equal(await page.evaluate(() => window.startCount), 1);
    assert.equal(await page.locator("body.running").count(), 1);
    await control("cover").click();
    await page.locator("#cover").waitFor();
    await settle();
    assert.equal(await page.locator("body.running").count(), 0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#enterArchive").press("Enter");
    await control("studio").click();
    await screen("studio");
    assert.equal(await page.evaluate(() => document.getAnimations().some(a =>
      a.effect.pseudoElement?.includes("view-transition"))), false);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await control("settings").click();
    await page.locator("#prefMotion").check();
    await control("close").click();
    await control("home").click();
    assert.equal(await page.locator("body").getAttribute("data-screen"), "home");
    assert.equal(await page.evaluate(() => document.getAnimations().some(a =>
      a.effect.pseudoElement?.includes("view-transition"))), false);
    assert.deepEqual(errors, []);
    console.log("PASS #128");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
