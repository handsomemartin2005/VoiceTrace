// Run node archive_handoff_test.cjs with Playwright and Edge (Windows) or Chrome.
// Exercise only the built-in synthetic demo from the generated offline page.
"use strict";
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

const url = pathToFileURL(resolve(__dirname, "index.html")).href;
const snapshot = page => page.evaluate(() => ({
  playing: document.body.classList.contains("running"),
  status: document.querySelector("#tracksub").textContent,
  position: Number(document.querySelector("#progress").value),
  selection: document.querySelector(".times").textContent,
  loop: document.querySelector("[data-act=loop]").getAttribute("aria-pressed"),
  saved: document.querySelector("footer [data-act=save]").classList.contains("saved"),
  count: document.querySelector("#fav").textContent,
}));

async function check(browser, keyboard, mode) {
  const viewport = keyboard ? { width: 390, height: 844 } : { width: 1366, height: 768 };
  const context = await browser.newContext({ viewport });
  const errors = [];
  context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
  await context.route("**/*", route =>
    /^(file|blob|data):/.test(route.request().url()) ? route.continue() : route.abort());
  try {
    const page = await context.newPage();
    await page.goto(url);
    await page.click("header [data-act=studio]");
    await page.waitForSelector(".ruler .times");
    const link = page.locator('a[href="#classic"]');
    assert.equal(await link.isVisible(), false);
    const selection = (await snapshot(page)).selection;
    const pro = page.locator('[data-layout="pro"]');
    if (keyboard) await pro.press("Enter");
    else await pro.click();
    assert(await link.isVisible());
    assert.equal((await snapshot(page)).selection, selection);
    await page.keyboard.press("s");
    if (mode !== "loop" && (await snapshot(page)).loop === "true") await page.keyboard.press("l");
    await page.click(mode === "loop" ? "[data-act=studioLoop]" : "[data-act=studioOnce]");
    const advanced = from => document.body.classList.contains("running") &&
      Number(document.querySelector("#progress").value) > from + .1;
    await page.waitForFunction(advanced, 15);
    // Unrelated navigation must leave playback alone.
    await page.evaluate(() => {
      const other = document.createElement("a");
      other.href = "#other";
      document.querySelector("header nav").append(other);
      other.click();
      other.remove();
    });
    assert((await snapshot(page)).playing);
    if (mode === "paused") await page.click("[data-act=play]");
    const before = await snapshot(page);
    assert(before.saved && before.count === "1");
    assert.equal(before.loop, String(mode === "loop"));
    assert.equal(before.playing, mode !== "paused");

    const [classic] = await Promise.all([
      page.waitForEvent("popup"), keyboard ? link.press("Enter") : link.click(),
    ]);
    const after = await snapshot(page);
    assert.equal(after.playing, false, "archive playback must pause on opening classic");
    assert.equal(after.status, "已暂停");
    assert.deepEqual(after, { ...before, playing: false, status: "已暂停", position: after.position });
    if (mode === "paused") assert.equal(after.position, before.position);
    else assert(after.position >= before.position && after.position < 20);

    await classic.waitForURL(url + "#classic");
    assert(await classic.evaluate(() => window.opener === null));
    await classic.waitForFunction(() => document.querySelector("#meta")?.textContent.includes("16 kHz"));
    await classic.click("nav [data-page=lab]");
    if (await classic.locator("#refTone").isVisible()) await classic.click("#refTone");
    // Wait beyond the full five-second loop to catch delayed restarts.
    if (mode === "loop") await classic.waitForTimeout(5400);
    await classic.close();
    assert.deepEqual(await snapshot(page), after);
    await page.click("[data-act=play]");
    assert((await snapshot(page)).position >= after.position - .01, "resume must not rewind the selection");
    await page.waitForFunction(advanced, after.position);
    const resumed = await snapshot(page);
    assert(resumed.position < after.position + 1, "resume at the paused position");
    assert.equal(resumed.status, mode === "loop" ? "选区循环" : "选区播放");
    assert.deepEqual(errors, []);
    console.log("PASS", viewport.width, keyboard ? "Enter" : "click", mode);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true, args: ["--mute-audio"],
  });
  try {
    for (const mode of ["loop", "normal", "paused"]) {
      const results = await Promise.allSettled([check(browser, false, mode), check(browser, true, mode)]);
      for (const result of results) if (result.status === "rejected") throw result.reason;
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
