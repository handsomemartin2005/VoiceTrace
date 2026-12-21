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
    await page.waitForSelector(".digest [data-act=detail]");
    const times = () => page.locator(".times").textContent();
    const undo = control("undoSelection"), redo = control("redoSelection");
    assert.equal(await undo.count(), 1);
    assert.ok(await undo.isDisabled() && await redo.isDisabled());
    const choices = [await times()];
    const box = await page.locator(".chart").boundingBox();
    for (const start of [0.19, 0.39, 0.77]) {
      await page.mouse.move(box.x + box.width * start, box.y + 90);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * (start + 0.14), box.y + 90, { steps: 10 });
      await page.mouse.up();
      choices.push(await times());
    }
    assert.equal(new Set(choices).size, 4);
    await undo.click();
    assert.equal(await times(), choices[2]);
    await undo.click();
    assert.equal(await times(), choices[1]);
    await redo.click();
    assert.equal(await times(), choices[2]);
    await page.waitForSelector(".digest [data-act=detail]");
    await control("detail").click();
    assert.ok((await page.locator("dialog[open]").innerText()).includes(choices[2]));
    await page.keyboard.press("Escape");
    await control("next").click();
    assert.ok(await redo.isDisabled());
    await control("home").click();
    await control("nextDisc").click();
    await control("studio").click();
    assert.ok(await undo.isDisabled() && await redo.isDisabled());
    await control("play").click();
    await control("play").click();
    assert.ok(await undo.isDisabled());
    assert.deepEqual(errors, []);
    console.log("PASS #160");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
