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
    const times = () => page.locator(".times").textContent();
    const save = page.locator(".ruler [data-act=save]");
    const ranges = [];
    for (let i = 0; i < 3; i++) {
      if (i) await control("next").click();
      ranges.push((await times()).replace(" – ", "–"));
      await save.click();
    }
    const list = page.locator("dialog [data-mark] small");
    await control("marks").click();
    assert.deepEqual(await list.allTextContents(), ranges);
    await page.locator("[data-del]").nth(1).click();
    const undo = page.locator("[data-act=undoMark]:visible");
    assert.equal(await undo.count(), 1);
    assert.match(await page.locator("dialog").last().textContent(), /VT-002|VT-001/);
    await undo.click();
    assert.deepEqual(await list.allTextContents(), ranges);
    assert.equal(await page.locator("#fav").textContent(), "3");
    await page.locator("[data-mark]").nth(1).click();
    assert.equal((await times()).replace(" – ", "–"), ranges[1]);
    await save.click();
    await undo.click();
    assert.ok(await save.evaluate(b => b.classList.contains("saved")));
    await save.click();
    await save.click();
    assert.equal(await undo.count(), 0);
    await control("marks").click();
    await page.locator("[data-del]").first().click();
    await page.locator("[data-del]").first().click();
    await undo.click();
    assert.deepEqual(await list.allTextContents(), [ranges[2], ranges[1]]);
    assert.ok(await page.locator("#blindBegin").isEnabled());
    await page.locator("[data-del]").first().click();
    assert.ok(await page.locator("#blindBegin").isDisabled());
    assert.deepEqual(errors, []);
    console.log("PASS #162");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
