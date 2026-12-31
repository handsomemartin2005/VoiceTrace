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
    // Observe the native transition at ready, even if a busy renderer drops frames.
    await page.addInitScript(() => {
      const transition = document.startViewTransition.bind(document);
      document.startViewTransition = update => {
        const next = transition(update);
        window.motionGroups = next.ready.then(() => document.getAnimations()
          .map(a => a.effect?.pseudoElement).filter(Boolean), () => []);
        return next;
      };
    });
    await open();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(pathToFileURL(join(__dirname, "index.html")).href + "#cover");
    const screen = name => page.waitForFunction(key => document.body.dataset.screen === key, name);
    const moving = async (...names) => {
      const groups = await page.evaluate(() => window.motionGroups);
      assert(groups, 'expected a fresh page transition');
      for (const name of names) assert(groups.includes("::view-transition-group(vt-" + name + ")"), name);
      await page.evaluate(() => { window.motionGroups = null; });
    };
    const settle = () => page.waitForFunction(() => !document.getAnimations().some(a =>
      a.effect?.pseudoElement?.includes("view-transition") && a.playState === "running"));
    await page.locator("#enterArchive").click();
    await moving("record");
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
    const move = async (name, ...extra) => {
      await control(name).click();
      await screen(name);
      await moving("wave", "player", ...extra);
      await settle();
      assert.equal(await page.locator("footer .play").count(), 1);
    };
    // Beginner mode hides album art. Both layouts share the waveform and player.
    await move("studio");
    assert.equal(await page.locator(".albumtop .album").isVisible(), false);
    await move("home");
    await move("studio");
    await page.locator('[data-layout="pro"]').click();
    assert(await page.locator(".albumtop .album").isVisible());
    await move("home", "record");
    await move("studio", "record");
    await page.locator('[data-layout="beginner"]').click();
    await move("home");
    for (const name of ["studio", "home", "studio"]) {
      await control(name).click();
      await screen(name);
    }
    await settle();
    assert.equal(await page.evaluate(() => window.startCount), 1);
    assert.equal(await page.locator("body.running").count(), 1);
    await control("cover").click();
    await screen("home");
    assert.equal(await page.locator("#cover").count(), 0);
    await settle();
    assert.equal(await page.locator("body.running").count(), 0);
    await page.emulateMedia({ reducedMotion: "reduce" });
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
