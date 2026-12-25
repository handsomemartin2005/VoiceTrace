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
    const play = page.locator("footer .play"), mute = control("mute"), vol = page.locator("#vol");
    const label = async (el, name) => {
      assert.equal(await el.getAttribute("aria-label"), name);
      assert.equal(await el.getAttribute("title"), name);
    };
    await label(play, "播放整曲");
    await play.press("Enter");
    await label(play, "暂停播放");
    await play.press("Space");
    await label(play, "继续播放整曲");
    await control("studio").click();
    await page.getByRole('button', { name: '专业', exact: true }).click();
    await control("only").click();
    await label(play, "暂停播放");
    await play.press("Enter");
    await label(play, "继续播放选区");
    const previous = await vol.inputValue();
    await label(mute, "静音");
    assert.equal(await mute.getAttribute("aria-pressed"), "false");
    await mute.press("Space");
    await label(mute, "解除静音");
    assert.equal(await mute.getAttribute("aria-pressed"), "true");
    assert.equal(await vol.inputValue(), "0");
    await control("home").click();
    await label(mute, "解除静音");
    await mute.press("Enter");
    assert.equal(await vol.inputValue(), previous);
    await label(mute, "静音");
    await vol.press("Home");
    await label(mute, "解除静音");
    await mute.click();
    assert.ok(Number(await vol.inputValue()) > 0);
    assert.equal(await mute.getAttribute("aria-pressed"), "false");
    assert.deepEqual(errors, []);
    console.log("PASS #152");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
